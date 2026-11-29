import { Router } from "express";
import {
  registerController,
  loginController,
  meController,
} from "./auth.controller.js";

import { authenticate } from "@/shared/middleware/authenticate.js";

import { refreshController } from "./refresh.controller.js";
import { logoutController, logoutAllController } from "./logout.controller.js";

export const authRouter = Router();

authRouter.route("/register").post(registerController);
authRouter.route("/login").post(loginController);
authRouter.route("/me").get(authenticate, meController);
authRouter.route("/refresh").post(refreshController);
authRouter.route("/logout").post(logoutController);
authRouter.route("/logout-all").post(authenticate, logoutAllController);
