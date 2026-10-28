import { Router } from "express";
import { registerController } from "./auth.controller.js";

export const authRouter = Router();

authRouter.route("/register").post(registerController);
