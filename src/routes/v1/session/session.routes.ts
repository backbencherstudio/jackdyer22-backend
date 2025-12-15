import { FastifyInstance } from "fastify";

import { upload } from "../../../config/storage.config";
import { verifyUser } from "../../../middleware/auth.middleware";
import { createSession, deleteSession, updateSession } from "./session.controllers";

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
      preHandler: [verifyUser("user", "admin"), upload.array("files")],
    },
    deleteSession
  );

  fastify.patch(
    "/update/:sessionId",
    {
      preHandler: [verifyUser("user", "admin"), upload.array("files")],
    },
    updateSession
  );
};

export default sessionRoutes;
