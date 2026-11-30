import { Router } from "express";
import {
  registerController,
  loginController,
  meController,
} from "./auth.controller.js";

import { authenticate } from "@/shared/middleware/authenticate.js";

import { refreshController } from "./refresh.controller.js";
import { logoutController, logoutAllController } from "./logout.controller.js";

import {
  loginRateLimiter,
  registerRateLimiter,
  refreshRateLimiter,
} from "@/shared/middleware/rate-limiters.js";

export const authRouter = Router();

authRouter.route("/register").post(registerRateLimiter, registerController);
authRouter.route("/login").post(loginRateLimiter, loginController);
authRouter.route("/me").get(authenticate, meController);
authRouter.route("/refresh").post(refreshRateLimiter, refreshController);
authRouter.route("/logout").post(logoutController);
authRouter.route("/logout-all").post(authenticate, logoutAllController);
