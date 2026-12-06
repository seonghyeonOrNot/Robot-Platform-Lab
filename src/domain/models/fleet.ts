import { z } from 'zod'

export const MachineStatusSchema = z.enum(['awaiting_setup', 'online', 'offline'])
export type MachineStatus = z.infer<typeof MachineStatusSchema>

export const OrganizationSchema = z.object({
  id: z.string(),
  name: z.string().min(1),
  namespace: z.string().min(1),
})
export type Organization = z.infer<typeof OrganizationSchema>

/** parentId가 있으면 중첩 Location. 최대 깊이는 MAX_LOCATION_DEPTH. */
export const LocationSchema = z.object({
  id: z.string(),
  orgId: z.string(),
  parentId: z.string().nullable(),
  name: z.string().min(1),
  createdAt: z.number(),
})
export type Location = z.infer<typeof LocationSchema>

export const MachineSchema = z.object({
  id: z.string(),
  orgId: z.string(),
  locationId: z.string(),
  name: z.string().min(1),
  status: MachineStatusSchema,
  createdAt: z.number(),
})
export type Machine = z.infer<typeof MachineSchema>

export const MachinePartSchema = z.object({
  id: z.string(),
  machineId: z.string(),
  name: z.string().min(1),
  isMain: z.boolean(),
  lastSeen: z.number().nullable(),
})
export type MachinePart = z.infer<typeof MachinePartSchema>

export const MAX_LOCATION_DEPTH = 3
