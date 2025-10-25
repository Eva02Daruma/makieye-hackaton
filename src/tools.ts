/**
 * Tool definitions for the AI chat agent
 * Tools can either require human confirmation or execute automatically
 */
import { tool, type ToolSet } from "ai";
import { z } from "zod/v3";

import type { Chat } from "./server";
import { getCurrentAgent } from "agents";
// Light schedule schema to avoid deep TS instantiation from agents/schedule
const scheduleInputSchema = z.object({
  description: z.string().optional(),
  when: z.union([
    z.object({ type: z.literal("scheduled"), date: z.union([z.date(), z.string()]) }),
    z.object({ type: z.literal("delayed"), delayInSeconds: z.number() }),
    z.object({ type: z.literal("cron"), cron: z.string() }),
    z.object({ type: z.literal("no-schedule") })
  ])
});

/**
 * Weather information tool that requires human confirmation
 * When invoked, this will present a confirmation dialog to the user
 */
const getWeatherInformation = tool({
  description: "show the weather in a given city to the user",
  inputSchema: z.object({ city: z.string() })
  // Omitting execute function makes this tool require human confirmation
});

/**
 * Local time tool that executes automatically
 * Since it includes an execute function, it will run without user confirmation
 * This is suitable for low-risk operations that don't need oversight
 */
const getLocalTime = tool({
  description: "get the local time for a specified location",
  inputSchema: z.object({ location: z.string() }),
  execute: async ({ location }) => {
    console.log(`Getting local time for ${location}`);
    return "10am";
  }
});

const scheduleTask = tool({
  description: "A tool to schedule a task to be executed at a later time",
  inputSchema: scheduleInputSchema,
  execute: async (input) => {
    // we can now read the agent context from the ALS store
    const { agent } = getCurrentAgent<Chat>();
    const { when, description } = (input ?? {}) as {
      // Keep types loose here to avoid deep generic instantiation issues
      // and ensure runtime guards handle correctness
      when?: any;
      description?: string;
    };

    function throwError(msg: string): string {
      throw new Error(msg);
    }
    if (!when || when.type === "no-schedule") {
      return "Not a valid schedule input";
    }
    const scheduleValue =
      when.type === "scheduled"
        ? (typeof when.date === "string" ? new Date(when.date) : when.date) // scheduled
        : when.type === "delayed"
        ? when.delayInSeconds // delayed
        : when.type === "cron"
        ? when.cron // cron
        : throwError("not a valid schedule input");
    try {
      agent!.schedule(scheduleValue!, "executeTask", description ?? "");
    } catch (error) {
      console.error("error scheduling task", error);
      return `Error scheduling task: ${error}`;
    }
    return `Task scheduled for type "${when.type}" : ${scheduleValue}`;
  }
});

/**
 * Tool to list all scheduled tasks
 * This executes automatically without requiring human confirmation
 */
const getScheduledTasks = tool({
  description: "List all tasks that have been scheduled",
  inputSchema: z.object({}),
  execute: async () => {
    const { agent } = getCurrentAgent<Chat>();

    try {
      const tasks = agent!.getSchedules();
      if (!tasks || tasks.length === 0) {
        return "No scheduled tasks found.";
      }
      return tasks;
    } catch (error) {
      console.error("Error listing scheduled tasks", error);
      return `Error listing scheduled tasks: ${error}`;
    }
  }
});

/**
 * Tool to cancel a scheduled task by its ID
 * This executes automatically without requiring human confirmation
 */
const cancelScheduledTask = tool({
  description: "Cancel a scheduled task using its ID",
  inputSchema: z.object({
    taskId: z.string().describe("The ID of the task to cancel")
  }),
  execute: async ({ taskId }) => {
    const { agent } = getCurrentAgent<Chat>();
    try {
      await agent!.cancelSchedule(taskId);
      return `Task ${taskId} has been successfully canceled.`;
    } catch (error) {
      console.error("Error canceling scheduled task", error);
      return `Error canceling task ${taskId}: ${error}`;
    }
  }
});

/**
 * Export all available tools
 * These will be provided to the AI model to describe available capabilities
 */
export const tools: ToolSet = {
  getWeatherInformation,
  getLocalTime,
  scheduleTask,
  getScheduledTasks,
  cancelScheduledTask,
  toggleBlush: tool({
    description: "Enable or disable blush overlay on cheeks",
    inputSchema: z.object({ enabled: z.boolean() }),
    execute: async ({ enabled }) => {
      const { agent } = getCurrentAgent<Chat>();
      try {
        // Update shared agent state; FaceDetector subscribes via useAgent on client
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (agent as any)?.setState?.({ blushEnabled: enabled });
        return `Blush ${enabled ? "enabled" : "disabled"}.`;
      } catch (e) {
        return `Failed to toggle blush: ${e}`;
      }
    }
  }),
  setBlushIntensity: tool({
    description: "Set blush intensity between 0 and 1",
    inputSchema: z.object({ intensity: z.number().min(0).max(1) }),
    execute: async ({ intensity }) => {
      const { agent } = getCurrentAgent<Chat>();
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (agent as any)?.setState?.({ blushIntensity: intensity });
        return `Blush intensity set to ${intensity}.`;
      } catch (e) {
        return `Failed to set blush intensity: ${e}`;
      }
    }
  }),
  toggleLandmarks: tool({
    description: "Enable or disable face landmarks logging/overlay",
    inputSchema: z.object({ enabled: z.boolean() }),
    execute: async ({ enabled }) => {
      const { agent } = getCurrentAgent<Chat>();
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (agent as any)?.setState?.({ showLandmarks: enabled });
        return `Landmarks ${enabled ? "enabled" : "disabled"}.`;
      } catch (e) {
        return `Failed to toggle landmarks: ${e}`;
      }
    }
  }),
  setBlushColor: tool({
    description: "Set blush color in HSL format (hue 0-360, saturation 0-100, lightness 0-100)",
    inputSchema: z.object({
      h: z.number().min(0).max(360),
      s: z.number().min(0).max(100),
      l: z.number().min(0).max(100)
    }),
    execute: async ({ h, s, l }) => {
      const { agent } = getCurrentAgent<Chat>();
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (agent as any)?.setState?.({ blushColor: { h, s, l } });
        return `Blush color set to HSL(${h}, ${s}%, ${l}%).`;
      } catch (e) {
        return `Failed to set blush color: ${e}`;
      }
    }
  }),
  autoBlushForTone: tool({
    description: "Automatically detect skin tone and apply recommended blush color",
    inputSchema: z.object({}),
    execute: async () => {
      const { agent } = getCurrentAgent<Chat>();
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (agent as any)?.setState?.({ autoBlushColor: true });
        return "Auto blush color enabled. Detecting skin tone...";
      } catch (e) {
        return `Failed to enable auto blush: ${e}`;
      }
    }
  })
} satisfies ToolSet;

/**
 * Implementation of confirmation-required tools
 * This object contains the actual logic for tools that need human approval
 * Each function here corresponds to a tool above that doesn't have an execute function
 */
export const executions = {
  getWeatherInformation: async ({ city }: { city: string }) => {
    console.log(`Getting weather information for ${city}`);
    return `The weather in ${city} is sunny`;
  }
};
