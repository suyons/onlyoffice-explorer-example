import { Request, Response } from "express";
import { registerUser, loginUser } from "@/services/user.service";

export class UserController {
  async register(req: Request, res: Response) {
    const { username, password } = req.body ?? {};
    if (!username || !password) {
      res.status(400).json({ status: false, message: "username and password are required" });
      return;
    }
    try {
      await registerUser(username as string, password as string);
      res.status(201).json({ status: true, message: "Account created" });
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Registration failed";
      res.status(409).json({ status: false, message: msg });
    }
  }

  async login(req: Request, res: Response) {
    const { username, password } = req.body ?? {};
    if (!username || !password) {
      res.status(400).json({ status: false, message: "username and password are required" });
      return;
    }
    try {
      const token = await loginUser(username as string, password as string);
      res.json({ status: true, token });
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Login failed";
      res.status(401).json({ status: false, message: msg });
    }
  }
}

export default new UserController();
