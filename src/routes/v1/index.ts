import { FastifyInstance } from "fastify";

import auth from "./auth/auth.routes";
import stripeRoutes from "./webhooks/stripe/webhooks.routes";
import sessions from "./session/session.routes";

async function routesV1(fastify: FastifyInstance) {
  const moduleRoutes = [
    { path: "/auth", route: auth },
    { path: "/sessions", route: sessions },
    { path: "/webhooks/stripe", route: stripeRoutes },
  ];

  moduleRoutes.forEach(({ path, route }) => {
    fastify.register(route, { prefix: path });
  });
}

export default routesV1;
