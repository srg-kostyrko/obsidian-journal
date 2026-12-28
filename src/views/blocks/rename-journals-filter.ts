/** Follows a journal rename in a block's journals filter; a missing filter stays missing, as it means every journal. */
export function renameJournalsFilter<TConfig extends { journals?: string[] | undefined }>(
  config: TConfig,
  oldName: string,
  newName: string,
): TConfig {
  if (config.journals === undefined) return config;
  return { ...config, journals: config.journals.map((name) => (name === oldName ? newName : name)) };
}
