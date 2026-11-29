import type { OutputStyle, OutputStyleConfig } from "@pixcode/shared";
import { ServiceChannels } from "@pixcode/shared";
import { createServiceDescriptor } from "../descriptors.js";

export interface IOutputStyleService {
  /**
   * Load all available output styles
   */
  listStyles(): Promise<{ styles: OutputStyle[] }>;

  /**
   * Add new output style
   */
  addStyle(params: { config: OutputStyleConfig }): Promise<void>;

  /**
   * Update existing output style
   */
  updateStyle(params: { id: string; config: OutputStyleConfig }): Promise<void>;

  /**
   * delete output style
   */
  deleteStyle(params: { id: string }): Promise<void>;

  /**
   * Get the user output styles directory path
   */
  getUserStylesDirectory(): Promise<{ path: string }>;

  /**
   * Set the currently active output style
   */
  setActiveStyle(params: { styleId: string }): Promise<void>;

  /**
   * Get the currently activated output style
   */
  getActiveStyle(): Promise<{ styleId: string | null }>;
}

export const IOutputStyleService = createServiceDescriptor<IOutputStyleService>(
  ServiceChannels.OutputStyle,
);
