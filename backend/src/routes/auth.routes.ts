import { Router } from "express";
import {
  getCurrentUser,
  loginUser,
  registerUser,
  updateUserPreferences,
} from "../controllers/auth.controller.js";
import { requireAuth } from "../middleware/auth.middleware.js";

const router = Router();

router.post("/register", registerUser);
router.post("/login", loginUser);
router.get("/me", requireAuth, getCurrentUser);
router.put("/preferences", requireAuth, updateUserPreferences);

export default router;
