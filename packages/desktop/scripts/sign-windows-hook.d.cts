declare function sign(configuration: { path: string; isNest?: boolean }): Promise<void>;

declare namespace sign {
  /**
   * Determine if the file is Windows PE (MZ magic number).
   * Return false only if successfully read and confirmed to be non-MZ (short files with less than 2 bytes);
   * Failure to open/read will throw an error, fail-closed by the caller (review CR-01).
   */
  function isWindowsPortableExecutable(filePath: string): Promise<boolean>;
}

export = sign;
