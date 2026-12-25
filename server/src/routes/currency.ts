import { Router } from "express";
import { currencyRates } from "../lib/currency.js";

export const currencyRouter = Router();

currencyRouter.get("/", (_req, res) => {
  res.setHeader("Cache-Control", "public, max-age=300");
  res.json(currencyRates());
});
