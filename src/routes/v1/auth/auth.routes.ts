import { FastifyInstance } from "fastify";
import {
  getRecentOtp,
  registerSendOtp,
  registerVerifyOtp,
  googleAuth,
  usersLogin,
  adminLogin,
  forgotPasswordSendOtp,
  forgotPasswordVerifyOtp,
  forgotPasswordReset,
  forgotPasswordRecentOtp,
  passwordReset,
  permissions,
  updateUser,
  getUserProfile,
} from "./auth.controllers";
import { upload } from "../../../config/storage.config";
import { verifyUser } from "../../../middleware/auth.middleware";

const authRoutes = (fastify: FastifyInstance) => {
  // User Registration and OTP Verification
  fastify.post("/register/sendotp", registerSendOtp);
  fastify.post("/register/verifyotp", registerVerifyOtp);
  fastify.post("/register/recentotp", getRecentOtp);

  ///login
  //google auth
  fastify.post("/register/google", googleAuth);

  //manual log
  fastify.post("/user/login", usersLogin);
  fastify.post("/admin/login", adminLogin);

  //forgot passwors
  fastify.post("/forgotpassword/sendotp", forgotPasswordSendOtp);
  fastify.post("/forgotpassword/verifyotp", forgotPasswordVerifyOtp);
  fastify.post("/forgotpassword/reset", forgotPasswordReset);
  fastify.post("/forgotpassword/recentotp", forgotPasswordRecentOtp);

  //reset password
  fastify.post("/resetpassword", { preHandler: verifyUser("user", "admin") }, passwordReset);

  //controll parmitions
  fastify.patch(
    "/parmitions",
    { preHandler: verifyUser("user", "admin") },
    permissions
  );

  fastify.patch(
    "/update",
    {
      preHandler: [verifyUser("user", "admin"), upload.single("avatar")],
    },
    updateUser
  );

  fastify.get(
    "/me",
    {
      preHandler: [verifyUser("user", "admin")],
    },
    getUserProfile
  );

};

export default authRoutes;
