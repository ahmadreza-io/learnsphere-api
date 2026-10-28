import { Router } from "express";
import { registerController, loginController } from "./auth.controller.js";

export const authRouter = Router();

authRouter.route("/register").post(registerController);
authRouter.route("/login").post(loginController);
