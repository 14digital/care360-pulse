export type Role = "ADMIN" | "SALES_PERSON";

export type ConversationStatus =
  | "ACTIVE"
  | "ASSIGNED"
  | "HUMAN_TAKEOVER"
  | "CLOSED"
  | "UNASSIGNED_QUEUE";

export type LeadStatus =
  | "NEW"
  | "HOT"
  | "COLD"
  | "FOLLOW_UP"
  | "CONVERTED"
  | "LOST";

export type MessageSenderType =
  | "CLIENT"
  | "AI_BOT"
  | "SALES_PERSON"
  | "SYSTEM";

export type MessageStatus =
  | "PENDING"
  | "SENT"
  | "DELIVERED"
  | "READ"
  | "FAILED";

export interface User {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  role: Role;
  isActive: boolean;
  rrSequence: number;
  care360UserId: string | null;
  createdAt: Date;
  updatedAt: Date;
  lastLoginAt: Date | null;
}

export interface WhatsAppConfig {
  id: string;
  phoneNumberId: string;
  wabaId: string;
  accessTokenEnc: string;
  displayName: string;
  displayPhone: string;
  isActive: boolean;
  aiSystemPrompt: string;
  aiModel: string;
  aiEnabled: boolean;
  rrPointer: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface Conversation {
  id: string;
  clientWaNumber: string;
  clientName: string | null;
  status: ConversationStatus;
  leadStatus: LeadStatus;
  assignedToId: string | null;
  assignedAt: Date | null;
  care360AssigneeId: string | null;
  care360AssigneeName: string | null;
  care360AssignedAt: Date | null;
  aiEnabled: boolean;
  needsHumanAt: Date | null;
  needsHumanReason: string | null;
  lastClientMessageAt: Date | null;
  internalNotes: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface Message {
  id: string;
  conversationId: string;
  direction: string;
  senderType: MessageSenderType;
  sentById: string | null;
  content: string;
  mediaUrl: string | null;
  mediaType: string | null;
  transcript: string | null;
  mediaMimeType: string | null;
  mediaBytes: number | null;
  isTemplate: boolean;
  templateName: string | null;
  templateParams: unknown;
  waMessageId: string | null;
  status: MessageStatus;
  createdAt: Date;
  updatedAt: Date;
}

export interface AssignmentLog {
  id: string;
  conversationId: string;
  assignedToId: string | null;
  method: string;
  assignedById: string | null;
  notes: string | null;
  createdAt: Date;
}

export interface WhatsAppTemplate {
  id: string;
  name: string;
  displayName: string;
  category: string;
  language: string;
  bodyText: string;
  variables: unknown;
  status: string;
  isActive: boolean;
  createdAt: Date;
}

export interface Notification {
  id: string;
  userId: string;
  title: string;
  body: string;
  type: string;
  conversationId: string | null;
  isRead: boolean;
  createdAt: Date;
}

export interface PushSubscription {
  id: string;
  userId: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  createdAt: Date;
}

export interface ApplicantProfile {
  id: string;
  waNumber: string;
  formData: unknown;
  formComplete: boolean;
  niNumberNorm: string | null;
  emailNorm: string | null;
  care360ApplicantId: string | null;
  care360SubmittedAt: Date | null;
  submitInFlightAt: Date | null;
  lastSubmitError: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface Care360Branch {
  branchId: string;
  name: string;
  slug: string | null;
  updatedAt: Date;
}

export interface Care360Lookup {
  id: string;
  type: string;
  refId: string;
  name: string;
  updatedAt: Date;
}
