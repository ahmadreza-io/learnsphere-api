import { Router } from "express";
import {
  registerController,
  loginController,
  meController,
} from "./auth.controller.js";

import { authenticate } from "@/shared/middleware/authenticate.js";

export const authRouter = Router();

authRouter.route("/register").post(registerController);
authRouter.route("/login").post(loginController);
authRouter.route("/me").get(authenticate, meController);
