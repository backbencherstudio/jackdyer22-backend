import { FastifyInstance } from "fastify";

import { upload } from "../../../config/storage.config";
import { verifyUser } from "../../../middleware/auth.middleware";
import {
  createSession,
  deleteSession,
  updateSession,
  getAllSessions
} from "./session.controllers";

const sessionRoutes = (fastify: FastifyInstance) => {
  fastify.post(
    "/create",
    {
      preHandler: [verifyUser("user", "admin"), upload.array("files")],
    },
    createSession
  );

  fastify.delete(
    "/delete/:sessionId",
    {
      preHandler: [verifyUser("user"), upload.array("files")],
    },
    deleteSession
  );

  fastify.patch(
    "/update/:sessionId",
    {
      preHandler: [verifyUser("user"), upload.array("files")],
    },
    updateSession
  );

  fastify.get(
    "/get-all-session",
    {
      preHandler: [verifyUser("user")],
    },
    getAllSessions
  );
};

export default sessionRoutes;
