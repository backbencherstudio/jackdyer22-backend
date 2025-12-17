import { FastifyRequest, FastifyReply } from "fastify";
import path from "path";
import { FileService } from "../../../utils/fileService";
import { getImageUrl } from "../../../utils/baseurl";

export const createSession = async (request, reply) => {
  try {
    const userId = request.user.id;

    const prisma = request.server.prisma;

    const {
      category,
      timerDuration,
      shotsRest,
      shotsCount,
      videoLength,
      comments,
    } = request.body;

    const files = request.files;

    //if not any file so no need to create session
    if (!files || files.length === 0) {
      return reply.code(400).send({
        success: false,
        message: "At least one file is required to create a session",
      });
    }

    if (!category) {
      return reply.code(400).send({
        success: false,
        message: "Session category is required",
      });
    }

    const newSession = await prisma.session.create({
      data: {
        userId,
        category,
        timerDuration: timerDuration ? Number(timerDuration) : null,
        shotsRest: shotsRest ? Number(shotsRest) : null,
        shotsCount: shotsCount ? Number(shotsCount) : null,
        videoLength: videoLength ? Number(videoLength) : null,
        comments,

        files: {
          create: files?.map((file) => ({
            userId,
            fileName: file.originalname,
            fileUrl: file.filename,
            fileType: file.mimetype,
            fileSize: file.size,
            fileExtension: path.extname(file.originalname),
          })),
        },
      },
      include: {
        files: {
          select: {
            id: true,
            fileName: true,
            fileUrl: true,
            fileType: true,
            fileSize: true,
            fileExtension: true,
          },
        },
      },
    });
    const filteredFiles = {
      ...newSession,
      files: newSession.files.map((file) => ({
        ...file,
        fileUrl: getImageUrl(file.fileUrl),
      })),
    };

    return reply.code(201).send({
      success: true,
      message: "Session created successfully",
      data: filteredFiles,
    });
  } catch (error) {
    request.log.error(error);

    const files = request.files;
    if (files?.length) {
      files.forEach((file) => FileService.removeFile(file.path));
    }

    return reply.code(500).send({
      success: false,
      message: "Internal Server Error",
      error: error instanceof Error ? error.message : "Unknown error",
    });
  }
};

export const deleteSession = async (request, reply) => {
  try {
    const prisma = request.server.prisma;

    const { sessionId } = request.params;

    const session = await prisma.session.findUnique({
      where: { id: sessionId },
      include: { files: true },
    });

    if (!session) {
      return reply.code(404).send({
        success: false,
        message: "Session not found",
      });
    }

    if (session.files?.length) {
      FileService.removeFiles(session.files.map((file) => file.fileUrl));
    }

    await prisma.session.delete({
      where: { id: sessionId },
    });

    return reply.code(200).send({
      success: true,
      message: "Session deleted successfully",
      data: { sessionId },
    });
  } catch (error) {
    request.log.error(error);

    return reply.code(500).send({
      success: false,
      message: "Internal Server Error",
      error: error instanceof Error ? error.message : "Unknown error",
    });
  }
};

export const updateSession = async (request, reply) => {
  try {
    const prisma = request.server.prisma;
    const { sessionId } = request.params;

    const {
      category,
      timerDuration,
      shotsRest,
      shotsCount,
      videoLength,
      comments,
      removeFile,
    } = request.body;

    const files = request.files;

    const session = await prisma.session.findUnique({
      where: { id: sessionId },
      include: { files: true },
    });

    if (!session) {
      return reply.code(404).send({
        success: false,
        message: "Session not found",
      });
    }

    // Handle removing existing files
    let removeFileIds: string[] = [];

    if (removeFile) {
      if (Array.isArray(removeFile)) {
        removeFileIds = removeFile;
      } else if (typeof removeFile === "string") {
        try {
          const parsed = JSON.parse(removeFile);
          if (Array.isArray(parsed)) {
            removeFileIds = parsed;
          } else {
            removeFileIds = [removeFile];
          }
        } catch {
          // If it's not valid JSON, treat it as a single ID
          removeFileIds = [removeFile];
        }
      }
    }

    if (removeFileIds.length) {
      const filesToRemove = await prisma.file.findMany({
        where: {
          id: { in: removeFileIds },
          sessionId,
        },
      });

      if (filesToRemove.length) {
        FileService.removeFiles(filesToRemove.map((file) => file.fileUrl));
      }

      await prisma.file.deleteMany({
        where: {
          id: { in: removeFileIds },
          sessionId,
        },
      });
    }

    // Handle adding new files
    if (files && files.length) {
      await prisma.file.createMany({
        data: files.map((file) => ({
          sessionId,
          userId: session.userId,
          fileName: file.originalname,
          fileUrl: file.filename,
          fileType: file.mimetype,
          fileSize: file.size,
          fileExtension: path.extname(file.originalname),
        })),
      });
    }

    const updatedSession = await prisma.session.update({
      where: { id: sessionId },
      data: {
        category: category ?? session.category,
        timerDuration: timerDuration
          ? Number(timerDuration)
          : session.timerDuration,
        shotsRest: shotsRest ? Number(shotsRest) : session.shotsRest,
        shotsCount: shotsCount ? Number(shotsCount) : session.shotsCount,
        videoLength: videoLength ? Number(videoLength) : session.videoLength,
        comments: comments ?? session.comments,
      },
      include: {
        files: {
          select: {
            id: true,
            fileName: true,
            fileUrl: true,
            fileType: true,
            fileSize: true,
            fileExtension: true,
          },
        },
      },
    });

    const filteredSession = {
      ...updatedSession,
      files: updatedSession.files.map((file) => ({
        ...file,
        fileUrl: getImageUrl(file.fileUrl),
      })),
    };

    return reply.code(200).send({
      success: true,
      message: "Session updated successfully",
      data: filteredSession,
    });
  } catch (error) {
    const files = request.files;
    if (files?.length) {
      files.forEach((file) => FileService.removeFile(file.path));
    }

    return reply.code(500).send({
      success: false,
      message: "Internal Server Error",
      error: error instanceof Error ? error.message : "Unknown error",
    });
  }
};

export const getAllSessions = async (request, reply) => {
  try {
    const prisma = request.server.prisma;
    const userId = request.user.id;

    const {
      category,
      page = 1,
      limit = 10,
    } = request.query;
    // "photos" | "videos" | "posing";

    const pageNumber = Number(page);
    const pageSize = Number(limit);
    const skip = (pageNumber - 1) * pageSize;

    const [files, totalFiles] = await Promise.all([
      prisma.file.findMany({
        where: {
          userId,
          ...(category && {
            session: {
              category,
            },
          }),
        },
        select: {
          fileUrl: true,
          session: {
            select: {
              createdAt: true,
            },
          },
        },
        orderBy: {
          session: {
            createdAt: "desc",
          },
        },
        skip,
        take: pageSize,
      }),

      prisma.file.count({
        where: {
          userId,
          ...(category && {
            session: {
              category,
            },
          }),
        },
      }),
    ]);

    const groupedByDate = {};

    files.forEach((file) => {
      const date = file.session.createdAt.toISOString().split("T")[0];

      if (!groupedByDate[date]) {
        groupedByDate[date] = [];
      }

      groupedByDate[date].push(getImageUrl(file.fileUrl));
    });

    const data = Object.entries(groupedByDate).map(([date, urls]) => ({
      date,
      urls,
    }));

    return reply.code(200).send({
      success: true,
      data,
      pagination: {
        page: pageNumber,
        limit: pageSize,
        totalFiles,
        totalPages: Math.ceil(totalFiles / pageSize),
        hasNextPage: skip + pageSize < totalFiles,
      },
    });
  } catch (error) {
    request.log.error(error);

    return reply.code(500).send({
      success: false,
      message: "Internal Server Error",
      error: error instanceof Error ? error.message : "Unknown error",
    });
  }
};
