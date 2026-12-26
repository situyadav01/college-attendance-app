import mongoose from "mongoose";

export function isValidObjectId(id: unknown): id is string {
  return typeof id === "string" && mongoose.isValidObjectId(id);
}

export function toObjectId(id: string): mongoose.Types.ObjectId {
  return new (mongoose.Types.ObjectId as unknown as new (s: string) => mongoose.Types.ObjectId)(id);
}
