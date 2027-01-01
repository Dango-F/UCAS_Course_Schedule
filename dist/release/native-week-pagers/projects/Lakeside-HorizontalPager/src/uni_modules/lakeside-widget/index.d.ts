export interface SyncOptions { snapshotJson: string; complete: (resultJson: string) => void }
export interface UpdateOptions { widgetId: number; optionsJson: string; complete: (resultJson: string) => void }
export function syncSnapshot(options: SyncOptions): void
export function getWidgetState(): string
export function getCourseReminders(): string
export function setCourseReminders(options: { settingsJson: string; complete: (resultJson: string) => void }): void
export function openReminderSettings(page: string): boolean
export function updateWidgetOptions(options: UpdateOptions): void
export function scheduleCourseRefresh(options: { complete: (resultJson: string) => void }): void
export function openCourseRefreshSettings(): boolean
export function openWidgetBackgroundSettings(): boolean
export function requestPinWidget(kind: string): string
export function consumePendingAction(): string | null
export function downloadPackage(options: { url: string; size: number; sha256: string; complete: (result: string) => void }): void
export function openDownloads(): boolean
