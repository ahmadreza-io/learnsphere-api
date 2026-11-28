import { Router } from "express";
import {
  registerController,
  loginController,
  meController,
} from "./auth.controller.js";

import { authenticate } from "@/shared/middleware/authenticate.js";
import { authorizeRoles } from "@/shared/middleware/authorize.js";

import { refreshController } from "./refresh.controller.js";

export const authRouter = Router();

authRouter.route("/register").post(registerController);
authRouter.route("/login").post(loginController);
authRouter.route("/me").get(authenticate, meController);
authRouter.route("/refresh").post(refreshController);

// Temporary endpoint for verifying role-based authorization.
authRouter
  .route("/authorization-check")
  .get(authenticate, authorizeRoles("instructor", "admin"), (req, res) => {
    res.status(200).json({
      success: true,
      message: "Role authorization passed",
      data: null,
    });
  });
