import { FastifyRequest, FastifyReply } from "fastify";
import bcrypt from "bcrypt";
import {
  forgotPasswordEmail,
  otpVerificationEmail,
  sendForgotPasswordOTP,
  sendTwoFactorOtp,
} from "../../../utils/email.config";

import { generateJwtToken } from "../../../utils/jwt.utils";
import { getImageUrl } from "../../../utils/baseurl";
import path from "path";
import fs from "fs";
import { v4 as uuidv4 } from "uuid";
import { authenticator } from "otplib";
import { uploadsDir } from "../../../config/storage.config";


const downloadAndSaveImage = async (imageUrl: string): Promise<string> => {
  try {
    const response = await fetch(imageUrl);
    if (!response.ok) throw new Error("Failed to download image");

    const buffer = await response.arrayBuffer();
    const filename = `${uuidv4()}.jpg`;
    const uploadDir = path.join(__dirname, "../../../../uploads");

    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }

    const filepath = path.join(uploadDir, filename);
    fs.writeFileSync(filepath, Buffer.from(buffer));

    return filename;
  } catch (error) {
    console.error("Error saving image:", error);
    throw new Error("Failed to download and save image");
  }
};

export const registerSendOtp = async (request, reply) => {
  try {
    const { email, password } = request.body;

    const missingField = ["email", "password"].find(
      (field) => !request.body[field]
    );

    // if env is NODE_ENV development message should "1234 is required!"
    if (missingField) {
      return reply.status(400).send({
        success: false,
        // message:  `${missingField} is required!`
        message: `murubbi! ${missingField} koi?`,
      });
    }

    const prisma = request.server.prisma;
    const redis = request.server.redis;

    const existingUser = await prisma.user.findUnique({
      where: { email },
    });

    if (existingUser) {
      return reply.status(400).send({
        success: false,
        // message: "User with this email already exists",
        message: "murubbi! ek email diye koybar register korben?",
      });
    }

    const otp = Math.floor(1000 + Math.random() * 9000).toString();

    const otpExpiry = Date.now() + 5 * 60 * 1000;

    otpVerificationEmail(email, otp);

    await redis
      .multi()
      .hset(`register-verify-otp:${email}`, {
        email,
        password,
        otp,
        expiration: otpExpiry.toString(),
      })
      .expire(`register-verify-otp:${email}`, 5 * 60)
      .exec();

    return reply.status(200).send({
      success: true,
      // message: "send otp in your email!",
      message: "hay Mr. Flutter Developer! OTP send korechi! apnar email e",
      otp: process.env.NODE_ENV === "development" ? otp : null,
    });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({
      succes: false,
      error: error.message,
      // message: "Internal Server Error"
      message: "Flutter Developer durbol!",
    });
  }
};

export const registerVerifyOtp = async (request, reply) => {
  try {
    const { email, otp } = request.body;

    // if (!email || !otp) {
    //   return reply.status(400).send({
    //     success: false,
    //     // message: "Email and OTP are required!",
    //     message: "murubbi! email and OTP koybar verify korben?",
    //   });
    // }

    const missingField = ["email", "otp"].find((field) => !request.body[field]);

    if (missingField) {
      return reply.status(400).send({
        success: false,
        // message: `${missingField} is required!`,
        message: `murubbi! ${missingField} koi?`,
      });
    }

    const redis = request.server.redis;
    const prisma = request.server.prisma;

    const userData = await redis.hgetall(`register-verify-otp:${email}`);

    console.log(userData);

    if (!Object.keys(userData || {}).length) {
      return reply.status(400).send({
        success: false,
        // message: "not found! please register again",
        message: "bodda apnar time expired! abr suro dori krn!",
      });
    }

    if (userData.otp !== otp) {
      return reply.status(400).send({
        success: false,
        message: "invalid OTP!",
      });
    }

    const now = Date.now();
    if (now > parseInt(userData.expiration)) {
      return reply.status(400).send({
        success: false,
        message: "OTP expired!",
      });
    }

    const hashedPassword = await bcrypt.hash(userData.password, 10);

    const newUser = await prisma.user.create({
      data: {
        name: userData.name,
        email: userData.email,
        password: hashedPassword,
      },
    });

    await redis.del(`register-verify-otp:${email}`);

    const token = generateJwtToken({
      id: newUser.id,
      email: newUser.email,
      type: newUser.type,
    });

    const { password, ...userdata } = newUser;

    return reply.status(200).send({
      success: true,
      message: "user registered successfully!",
      data: userdata,
      token,
    });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({
      success: false,
      // message: "Internal Server Error",
      message: "Flutter Developer durbol!",
      error: error.message,
    });
  }
};

export const getRecentOtp = async (request, reply) => {
  try {
    const { email } = request.body;

    if (!email) {
      return reply.status(400).send({
        success: false,
        message: "Email is required!",
      });
    }

    const redis = request.server.redis;

    const otpData = await redis.hgetall(`register-verify-otp:${email}`);

    if (!Object.keys(otpData || {}).length) {
      return reply.status(404).send({
        success: false,
        message: "not found! please register again",
      });
    }

    const newOtp = Math.floor(1000 + Math.random() * 9000).toString();
    const newExpiry = Date.now() + 5 * 60 * 1000;

    await redis
      .multi()
      .hset(`register-verify-otp:${email}`, {
        ...otpData,
        otp: newOtp,
        expiration: newExpiry.toString(),
      })
      .expire(`register-verify-otp:${email}`, 5 * 60)
      .exec();

    otpVerificationEmail(email, newOtp);

    return reply.status(200).send({
      success: true,
      message: "OTP resent successfully",
      otp: process.env.NODE_ENV === "development" ? newOtp : null,
    });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({
      success: false,
      // message: "Internal Server Error",
      message: "Flutter Developer durbol!",
      error: error instanceof Error ? error.message : "Unknown error",
    });
  }
};

///login
export const googleAuth = async (request, reply) => {
  try {
    const { email, name, image } = request.body;

    const missingField = ["email", "name", "image"].find(
      (field) => !request.body[field]
    );

    if (missingField) {
      return reply.status(400).send({
        success: false,
        // message: `${missingField} is required!`,
        message: `murubbi! ${missingField} koi?`,
      });
    }

    const prisma = request.server.prisma;

    const existingUser = await prisma.user.findUnique({ where: { email } });

    if (existingUser) {
      const token = generateJwtToken({
        id: existingUser.id,
        email: existingUser.email,
        type: existingUser.type,
      });

      const userResponse = {
        ...existingUser,
        avatar: existingUser.avatar ? getImageUrl(existingUser.avatar) : null,
      };

      return reply.status(200).send({
        success: true,
        message: "User found, login successful!",
        data: userResponse,
        token,
      });
    }

    const processedAvatar = image ? await downloadAndSaveImage(image) : null;

    const newUser = await prisma.user.create({
      data: {
        email,
        name,
        ...(processedAvatar && { avatar: processedAvatar }),
      },
    });

    // const chatRoom = await prisma.chatRoom.create({
    //   data: {
    //     userId: newUser.id,
    //   },
    // });

    // if (chatRoom) {
    //   console.log("chatRoom: ", chatRoom);
    // }
    // console.log(chatRoom);

    // console.log("roome :", chatRoom);

    const token = generateJwtToken({
      id: newUser.id,
      email: newUser.email,
      type: newUser.type,
    });

    const userResponse = {
      ...newUser,
      avatar: newUser.avatar ? getImageUrl(`/uploads/${newUser.avatar}`) : null,
    };

    return reply.status(201).send({
      success: true,
      message: "New user created successfully!",
      data: userResponse,
      token,
    });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({
      success: false,
      // message: "Internal Server Error",
      message: "Flutter Developer durbol!",
      error: error instanceof Error ? error.message : "Unknown error",
    });
  }
};

export const usersLogin = async (request, reply) => {
  try {
    const { email, password } = request.body;

    const missingField = ["email", "password"].find(
      (field) => !request.body[field]
    );

    if (missingField) {
      return reply.status(400).send({
        success: false,
        // message: `${missingField} is required!`,
        message: `murubbi! ${missingField} koi?`,
      });
    }
    const prisma = request.server.prisma;

    const user = await prisma.user.findUnique({ where: { email } });

    if (!user || user.type === "admin") {
      return reply.status(404).send({
        success: false,
        // message: "User not found",
        message: "murobbi apnar account nai! age register korben?",
      });
    }

    const passwordMatch = await bcrypt.compare(password, user.password);

    if (!passwordMatch) {
      return reply.status(401).send({
        success: false,
        // message: "Invalid password",
        message: "password to mile na! amk 500৳ TK pay krn! thik kre dibo?",
      });
    }

    const token = generateJwtToken({
      id: user.id,
      email: user.email,
      type: user.type,
    });

    const userResponse = {
      ...user,
      avatar: user.avatar ? getImageUrl(`/uploads/${user.avatar}`) : null,
    };

    delete userResponse.password;

    return reply.status(200).send({
      success: true,
      message: "Login successful",
      data: userResponse,
      token,
    });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({
      success: false,
      // message: "Internal Server Error",
      message: "Flutter Developer durbol!",
      error: error instanceof Error ? error.message : "Unknown error",
    });
  }
};

export const adminLogin = async (request, reply) => {
  try {
    const { email, password } = request.body;

    const missingField = ["email", "password"].find(
      (field) => !request.body[field]
    );

    if (missingField) {
      return reply.status(400).send({
        success: false,
        message: `${missingField} is required!`,
      });
    }
    const prisma = request.server.prisma;

    const user = await prisma.user.findUnique({ where: { email } });

    if (!user || user.type === "user") {
      return reply.status(404).send({
        success: false,
        message: "Credential not match!",
      });
    }

    const passwordMatch = await bcrypt.compare(password, user.password);

    if (!passwordMatch) {
      return reply.status(401).send({
        success: false,
        message: "Invalid password",
      });
    }

    const token = generateJwtToken({
      id: user.id,
      email: user.email,
      type: user.type,
    });

    const userResponse = {
      ...user,
      avatar: user.avatar ? getImageUrl(user.avatar) : null,
    };

    delete userResponse.password;

    return reply.status(200).send({
      success: true,
      message: "admin Login successful",
      data: userResponse,
      token,
    });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({
      success: false,
      // message: "Internal Server Error",
      message: "Flutter Developer durbol!",
      error: error instanceof Error ? error.message : "Unknown error",
    });
  }
};

export const forgotPasswordSendOtp = async (request, reply) => {
  try {
    const { email } = request.body;

    if (!email) {
      return reply.status(400).send({
        success: false,
        // message: "Email is required!",
        message: "murubbi! email koi?",
      });
    }

    const prisma = request.server.prisma;
    const redis = request.server.redis;

    const existingUser = await prisma.user.findUnique({
      where: { email },
    });

    if (!existingUser) {
      return reply.status(404).send({
        success: false,
        // message: "User with this email does not exist",
        message: "murobbi apnar account nai! age register krn?",
      });
    }

    const otp = Math.floor(1000 + Math.random() * 9000).toString();
    const otpExpiry = Date.now() + 5 * 60 * 1000;

    forgotPasswordEmail(email, otp);

    await redis
      .multi()
      .hset(`forgot-password-otp:${email}`, {
        email,
        otp,
        expiration: otpExpiry.toString(),
        userId: existingUser.id.toString(),
        permission_to_update_password: "true",
      })
      .expire(`forgot-password-otp:${email}`, 5 * 60)
      .exec();

    return reply.status(200).send({
      success: true,
      // message: "OTP sent to your email for password reset",
      message: "hay Mr. Flutter Developer! OTP send korechi! apnar email e",
      otp: process.env.NODE_ENV === "development" ? otp : null,
    });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({
      success: false,
      // message: "Internal Server Error",
      message: "Flutter Developer durbol!",
      error: error instanceof Error ? error.message : "Unknown error",
    });
  }
};

export const forgotPasswordVerifyOtp = async (request, reply) => {
  try {
    const { email, otp } = request.body;

    const missingField = ["email", "otp"].find((field) => !request.body[field]);

    if (missingField) {
      return reply.status(400).send({
        success: false,
        message: `${missingField} is required!`,
      });
    }

    const redis = request.server.redis;
    const prisma = request.server.prisma;

    const otpData = await redis.hgetall(`forgot-password-otp:${email}`);

    if (!Object.keys(otpData || {}).length) {
      return reply.status(400).send({
        success: false,
        message: "OTP not found or expired!",
      });
    }

    if (otpData.otp !== otp) {
      return reply.status(400).send({
        success: false,
        message: "Invalid OTP!",
      });
    }

    const now = Date.now();
    if (now > parseInt(otpData.expiration)) {
      return reply.status(400).send({
        success: false,
        message: "OTP expired!",
      });
    }

    if (otpData.permission_to_update_password !== "true") {
      return reply.status(400).send({
        success: false,
        message: "Permission to update password not granted!",
      });
    }

    const user = await prisma.user.findUnique({
      where: { email },
    });

    if (!user) {
      return reply.status(404).send({
        success: false,
        message: "User not found!",
      });
    }

    await redis.expire(`forgot-password-otp:${email}`, 10 * 60);

    return reply.status(200).send({
      success: true,
      // message: "OTP verified successfully! You can now reset your password.",
      message:
        "hay Mr. Flutter Developer! OTP verified successfully! You can now reset your password.",
    });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({
      success: false,
      // message: "Internal Server Error",
      message: "Flutter Developer durbol!",
      error: error instanceof Error ? error.message : "Unknown error",
    });
  }
};

export const forgotPasswordReset = async (request, reply) => {
  try {
    const { email, password } = request.body;

    const missingField = ["email", "password"].find(
      (field) => !request.body[field]
    );

    if (missingField) {
      return reply.status(400).send({
        success: false,
        message: `${missingField} is required!`,
      });
    }

    const redis = request.server.redis;
    const prisma = request.server.prisma;

    const otpData = await redis.hgetall(`forgot-password-otp:${email}`);
    console.log(otpData);

    if (!Object.keys(otpData || {}).length) {
      return reply.status(400).send({
        success: false,
        // message: "Password reset session expired!",
        message: "bodda apnar time expired! abr suro dori krn!",
      });
    }

    if (otpData.permission_to_update_password !== "true") {
      return reply.status(400).send({
        success: false,
        // message: "Permission to update password not granted!",
        message: "amk 500৳ TK pay krn! thik kre dibo?",
      });
    }

    const user = await prisma.user.findUnique({
      where: { email },
    });

    if (!user) {
      return reply.status(404).send({
        success: false,
        message: "User not found!",
      });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    await prisma.user.update({
      where: { email },
      data: { password: hashedPassword },
    });

    await redis.del(`forgot-password-otp:${email}`);

    return reply.status(200).send({
      success: true,
      // message: "Password reset successfully!",
      message: "hay Mr. Flutter Developer! Password reset successfully!",
    });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({
      success: false,
      // message: "Internal Server Error",
      message: "Flutter Developer durbol!",
      error: error instanceof Error ? error.message : "Unknown error",
    });
  }
};

export const forgotPasswordRecentOtp = async (request, reply) => {
  try {
    const { email } = request.body;

    if (!email) {
      return reply.status(400).send({
        success: false,
        message: "Email is required!",
      });
    }

    const redis = request.server.redis;
    const prisma = request.server.prisma;

    const existingUser = await prisma.user.findUnique({
      where: { email },
    });

    if (!existingUser) {
      return reply.status(404).send({
        success: false,
        message: "User with this email does not exist",
      });
    }

    const otpData = await redis.hgetall(`forgot-password-otp:${email}`);

    if (!Object.keys(otpData || {}).length) {
      return reply.status(404).send({
        success: false,
        // message: "No active OTP session found. Please request a new OTP.",
        message: "bodda apnar time expired! abr suro dori krn!",
      });
    }

    const newOtp = Math.floor(1000 + Math.random() * 9000).toString();
    const newExpiry = Date.now() + 5 * 60 * 1000;

    await redis
      .multi()
      .hset(`forgot-password-otp:${email}`, {
        ...otpData,
        otp: newOtp,
        expiration: newExpiry.toString(),
      })
      .expire(`forgot-password-otp:${email}`, 5 * 60)
      .exec();

    sendForgotPasswordOTP(email, newOtp);

    return reply.status(200).send({
      success: true,
      message: "New OTP sent successfully",
      otp: process.env.NODE_ENV === "development" ? newOtp : null,
    });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({
      success: false,
      // message: "Internal Server Error",
      message: "Flutter Developer durbol!",
      error: error instanceof Error ? error.message : "Unknown error",
    });
  }
};

export const passwordReset = async (request, reply) => {
  try {
    const { newPassword, oldPasswoed } = request.body;

    const userId = request.user.id;
    const prisma = request.server.prisma;

    if (!newPassword || !oldPasswoed) {
      return reply.status(400).send({
        success: false,
        message: "Old password and new password are required!",
      });
    }
    const user = await prisma.user.findUnique({
      where: { id: userId },
    });
    if (!user) {
      return reply.status(404).send({
        success: false,
        message: "User not found!",
      });
    }
    const isOldPasswordValid = await bcrypt.compare(oldPasswoed, user.password);
    if (!isOldPasswordValid) {
      return reply.status(401).send({
        success: false,
        message: "Old password is incorrect!",
      });
    }
    const hashedNewPassword = await bcrypt.hash(newPassword, 10);

    await prisma.user.update({
      where: { id: userId },
      data: { password: hashedNewPassword },
    });

    return reply.status(200).send({
      success: true,
      message: "Password reset successfully!",
      data: { id: user.id, email: user.email },
    });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({
      success: false,
      message: "Internal Server Error",
      error: error instanceof Error ? error.message : "Unknown error",
    });
  }
};

export const permissions = async (request, reply) => {
  try {
    const prisma = request.server.prisma;
    const userId = request.user?.id;

    if (!userId) {
      return reply.status(401).send({
        success: false,
        message: "User not authenticated",
      });
    }

    const permissions = request.body;

    // Check if at least one permission is provided
    if (Object.keys(permissions).length === 0) {
      return reply.status(400).send({
        success: false,
        message: "At least one permission field is required",
      });
    }

    const validFields = [
      "notificationAccess",
      "emailAccess",
    ];

    // Check if all provided fields are valid
    for (const field of Object.keys(permissions)) {
      if (!validFields.includes(field)) {
        return reply.status(400).send({
          success: false,
          message: `Invalid field: "${field}". Valid fields are: ${validFields.join(
            ", "
          )}`,
        });
      }
    }

    // Check if all values are boolean
    for (const [key, value] of Object.entries(permissions)) {
      if (typeof value !== "boolean") {
        return reply.status(400).send({
          success: false,
          message: `"${key}" must be true or false`,
        });
      }
    }

    // Update user permissions
    const updatedUser = await prisma.user.update({
      where: { id: userId },
      data: permissions,
      select: {
        id: true,
        notificationAccess: true,
        emailAccess: true,
      },
    });

    return reply.send({
      success: true,
      message: "Permissions updated",
      data: {
        userId: userId,
        ...updatedUser,
      },
    });
  } catch (error) {
    request.log.error(error);

    if (error.code === "P2025") {
      return reply.status(404).send({
        success: false,
        message: "User not found",
      });
    }

    return reply.status(500).send({
      success: false,
      message: "developer durbol!",
    });
  }
};


export const updateUser = async (request, reply) => {
  const removeFile = (filePath: string) => {
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  };

  try {
    const prisma = request.server.prisma;
    const userId = request.user?.id;

    if (!userId) {
      return reply.code(401).send({
        success: false,
        message: "Unauthorized",
      });
    }

    const allowedFields = [
      "name",
      "timezone",
      "gender",
      "old",
      "height",
      "Weight",
      "bio",
    ];

    const updateData: Record<string, any> = {};

    // Populate updateData
    for (const field of allowedFields) {
      const value = request.body?.[field];
      if (value !== undefined && value !== null && value !== "") {
        updateData[field] = value;
      }
    }

    // Handle avatar upload
    if (request.file) {
      const currentUser = await prisma.user.findUnique({
        where: { id: userId },
        select: { avatar: true },
      });

      if (currentUser?.avatar) {
        removeFile(path.join(uploadsDir, currentUser.avatar));
      }

      updateData.avatar = request.file.filename;
    }

    if (Object.keys(updateData).length === 0) {
      return reply.code(400).send({
        success: false,
        message: "At least one field must be provided for update",
      });
    }

    const updatedUser = await prisma.user.update({
      where: { id: userId },
      data: updateData,
    });

    return reply.code(200).send({
      success: true,
      message: "Profile updated successfully",
      data: {
        ...updatedUser,
        avatar: updatedUser.avatar
          ? getImageUrl(updatedUser.avatar)
          : null,
      },
    });
  } catch (error) {
    request.log.error(error);

    if (request.file?.path) {
      removeFile(request.file.path);
    }

    return reply.code(500).send({
      success: false,
      message: "Internal Server Error",
      error: error instanceof Error ? error.message : "Unknown error",
    });
  }
};

export const getUserProfile = async (request, reply) => {
  try {
    const prisma = request.server.prisma;
    const userId = request.user?.id;
    const user = await prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      return reply.status(404).send({
        success: false,
        // message: "User not found",
        message: "murobbi apnar account nai! age register korben?",
      });
    }
    const { password, ...userData } = user;

    return reply.status(200).send({
      success: true,
      message: "User profile fetched successfully",
      data: {
        ...userData,
        avatar: user.avatar ? getImageUrl(user.avatar) : null,
      },
    });
  } catch (error) {
    request.log.error(error);
    return reply.status(500).send({
      success: false,
      // message: "Internal Server Error",
      message: "Flutter Developer durbol!",
      error: error instanceof Error ? error.message : "Unknown error",
    });
  }
};
