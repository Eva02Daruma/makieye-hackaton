import { z } from "zod/v3";

export const FaceShapeEnum = z.enum([
  "oval",
  "round",
  "square",
  "heart",
  "diamond",
  "rectangular",
  "triangle"
]);

export const FaceProfileSchema = z.object({
  id: z.string().min(1).optional(),
  shape: FaceShapeEnum.optional(),
  skinTone: z.enum(["fair", "light", "medium", "tan", "deep"]).optional(),
  undertone: z.enum(["cool", "neutral", "warm"]).optional(),
  eyeShape: z
    .enum(["almond", "round", "monolid", "hooded", "downturned", "upturned", "deep-set", "wide-set"]) 
    .optional(),
  notes: z.string().max(2000).optional(),
  updatedAt: z.string().optional(),
});

export type FaceProfile = z.infer<typeof FaceProfileSchema>;
