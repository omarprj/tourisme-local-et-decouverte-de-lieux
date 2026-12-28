import { Router } from "express";
import { asyncHandler } from "../errors.js";
import { connecter } from "../lib/auth.js";

const router = Router();

router.post("/login", asyncHandler(async (req, res) => {
  res.json({ token: connecter(req.body?.email, req.body?.password, req.ip), email: req.body.email });
}));

export default router;
