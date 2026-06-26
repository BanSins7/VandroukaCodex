export enum AppScreen {
  AUTH = "AUTH",
  PLANNER = "PLANNER",
  MAP = "MAP",
  ESTIMATES = "ESTIMATES",
}

export interface User {
  id: string;
  name: string;
  email: string;
  avatar?: string;
  color: string;
}

export interface TravelGroup {
  id: string;
  name: string;
  destination: string;
  coverImage: string;
  members: User[];
  progress: number;
  budget: number;
  startDate: string;
  endDate: string;
}

export interface Activity {
  id: string;
  name: string;
  category: "culture" | "food" | "nature" | "entertainment" | "other";
  price: number;
  rating: number;
  image: string;
  description: string;
  coordinates: [number, number];
  duration?: string;      // время посещения, напр. "2-3 часа"
  city?: string;          // город
  region?: string;        // регион
  assignedTo?: string[];  // user IDs
  // Image metadata (optional, from attractions dataset)
  imageSource?: string;
  imageVerified?: boolean;
  imageConfidence?: string;
  imageNeedsReview?: boolean;
  // Original attraction subcategory for emoji placeholder mapping
  subcategory?: string;
}

export interface MessageReaction {
  emoji: string;
  userIds: string[];
}

export interface Message {
  id: string;
  userId: string;
  text: string;
  timestamp: string;
  type: "user" | "ai" | "system";
  replyTo?: string; // ID сообщения, на которое отвечаем
  reactions?: MessageReaction[];
}
