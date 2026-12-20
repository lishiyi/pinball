import { useEffect, useState } from 'react';
import { COLLECTIBLE_CREATURE_IDS } from '../../data/creatures';
import type { CameraMode } from '../../engine/cameraController';
import type { ControlMode } from '../../engine/tableSimulation';
import { decodeSaveCode, encodeSaveCode } from '../../game/saveCodec';
import type { SaveData } from '../../game/saveMigrations';
import { type UpdateState, updateManager } from '../../game/updateManager';
import { zhCN } from '../../locales/zh-CN';
import {
  type AudioStatus,
  audioEngine,
  DUNGEON_BGM_TRACKS,
  getBgmTrackSpec,
} from '../../platform/audio';

export interface SettingsModalProps {
  save: SaveData | null;
  audioStatus: AudioStatus;
  updateState: UpdateState;
  controlMode: ControlMode;
  autoSkill: boolean;
  cameraMode: CameraMode;
  showPerfOverlay: boolean;
  onToggleControlMode: () => void;
  onToggleAutoSkill: () => void;
  onSelectCameraMode: (mode: CameraMode) => void;
  onTogglePerfOverlay: () => void;
  onImportSave: (imported: SaveData) => void;
  onResetSave: () => void;
  onOpenChecklist: () => void;
  onClose: () => void;
}

const CAMERA_MODE_OPTIONS: readonly { mode: CameraMode; label: string; hint: string }[] = [
  { mode: 'discrete-640', label: '640 离散', hint: '默认双层' },
  { mode: 'follow-580', label: '580 微随动', hint: '矮屏放大' },
  { mode: 'continuous', label: 'Plan B 跟随', hint: '连续镜头' },
];

async function copyTextWithFallback(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below for iOS Standalone / restricted contexts.
    }
  }
  if (typeof document === 'undefined') return false;
  try {
    const el = document.createElement('textarea');
    el.value = text;
    el.setAttribute('readonly', 'true');
    el.style.position = 'fixed';
    el.style.opacity = '0';
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(el);
    return ok;
  } catch {
    return false;
  }
}

export default function SettingsModal({
  save,
  audioStatus,
  updateState,
  controlMode,
  autoSkill,
  cameraMode,
  showPerfOverlay,
  onToggleControlMode,
  onToggleAutoSkill,
  onSelectCameraMode,
  onTogglePerfOverlay,
  onImportSave,
  onResetSave,
  onOpenChecklist,
  onClose,
}: SettingsModalProps) {
  const [exportCode, setExportCode] = useState<string>('');
  const [exportBusy, setExportBusy] = useState(false);
  const [exportMessage, setExportMessage] = useState<string | null>(null);

  const [importInput, setImportInput] = useState('');
  const [importBusy, setImportBusy] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [pendingImport, setPendingImport] = useState<SaveData | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    return () => {
      audioEngine.stopPreviewBgm();
    };
  }, []);

  const activeBgmTrack = getBgmTrackSpec(audioStatus.bgmTheme);

  const handleGenerateExport = async () => {
    if (!save) return;
    setExportBusy(true);
    setExportMessage(null);
    try {
      const code = await encodeSaveCode(save);
      setExportCode(code);
      setExportMessage(`已生成存档码（${code.length} 字符，含 CRC32 校验）`);
    } catch {
      setExportMessage('导出失败，当前浏览器可能不支持 deflate-raw');
    } finally {
      setExportBusy(false);
    }
  };

  const handleCopyExport = async () => {
    if (!exportCode) return;
    const ok = await copyTextWithFallback(exportCode);
    setExportMessage(
      ok ? '✅ 已复制到剪贴板，可粘贴到备忘录或主屏幕 PWA' : '请长按文本框手动全选复制',
    );
  };

  const handleValidateImport = async () => {
    setImportBusy(true);
    setImportError(null);
    setPendingImport(null);
    try {
      const result = await decodeSaveCode(importInput);
      if (!result.ok) {
        setImportError(result.message);
      } else {
        setPendingImport(result.save);
      }
    } finally {
      setImportBusy(false);
    }
  };

  const handleConfirmImport = () => {
    if (!pendingImport) return;
    audioEngine.playCaptureHeart();
    onImportSave(pendingImport);
    setPendingImport(null);
    setImportInput('');
    setImportError(null);
  };

  const previewUnlockedCount = pendingImport
    ? COLLECTIBLE_CREATURE_IDS.filter((id) => pendingImport.meta.unlockedCreatures.includes(id))
        .length
    : 0;

  return (
    <div
      data-testid="settings-modal"
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/72 p-3 backdrop-blur-xs"
    >
      <div className="sticker-card flex max-h-[88dvh] w-full max-w-[390px] flex-col overflow-hidden p-3">
        {/* Header */}
        <div className="flex items-center justify-between gap-2 pb-2">
          <div>
            <h2 className="text-base font-extrabold text-[#462c49]">⚙️ {zhCN.m4.settingsTitle}</h2>
            <p className="text-[11px] font-bold text-[#5a385e]/85">{zhCN.m4.settingsSubtitle}</p>
          </div>
          <button
            type="button"
            data-testid="settings-close-btn"
            onClick={() => {
              audioEngine.playFlipperClick();
              onClose();
            }}
            className="sticker-btn bg-[#f7ebd4] px-2.5 py-1 text-xs font-extrabold text-[#462c49]"
          >
            关闭
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="touch-scroll flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto pr-0.5 pb-1">
          {/* 1. Audio & 3 Procedural Dungeon BGMs */}
          <section className="rounded-2xl border-2 border-[#462c49]/18 bg-[#fff8ec] p-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-extrabold text-[#462c49]">🎵 音频与 3 套地牢 BGM</h3>
              <span className="rounded-full bg-[#f7ebd4] px-2 py-0.5 text-[9px] font-extrabold text-[#5a385e]">
                {audioStatus.bgmPlaying ? `播放中 · ${activeBgmTrack.shortLabel}` : '已停止'}
              </span>
            </div>

            <div className="mt-2 grid grid-cols-3 gap-1.5">
              <button
                type="button"
                data-testid="settings-sfx-toggle"
                onClick={() => {
                  void audioEngine.unlock();
                  audioEngine.setSfxEnabled(!audioStatus.sfxEnabled);
                }}
                className={`sticker-btn py-1.5 text-[11px] font-extrabold ${
                  audioStatus.sfxEnabled
                    ? 'bg-[#5bd1a4] text-[#1d3a2f]'
                    : 'bg-[#e5d8c3] text-[#5a385e]'
                }`}
              >
                {audioStatus.sfxEnabled ? '🔊 音效开' : '🔈 音效关'}
              </button>
              <button
                type="button"
                data-testid="settings-bgm-toggle"
                onClick={() => {
                  void audioEngine.unlock();
                  audioEngine.setBgmEnabled(!audioStatus.bgmEnabled);
                }}
                className={`sticker-btn py-1.5 text-[11px] font-extrabold ${
                  audioStatus.bgmEnabled
                    ? 'bg-[#ffbe55] text-[#23152a]'
                    : 'bg-[#e5d8c3] text-[#5a385e]'
                }`}
              >
                {audioStatus.bgmEnabled ? '🎶 BGM 开' : '🔇 BGM 关'}
              </button>
              <button
                type="button"
                data-testid="settings-mute-toggle"
                onClick={() => audioEngine.toggleMuted()}
                className={`sticker-btn py-1.5 text-[11px] font-extrabold ${
                  audioStatus.muted ? 'bg-[#ff7b6b] text-[#fff8ec]' : 'bg-[#f7ebd4] text-[#462c49]'
                }`}
              >
                {audioStatus.muted ? '🔇 全静音' : '🔉 正常'}
              </button>
            </div>

            <div className="mt-2.5 flex items-center justify-between gap-2">
              <span className="text-[10px] font-extrabold text-[#5a385e]">🎼 主题试听</span>
              <span className="truncate text-[9px] font-bold text-[#5a385e]/75">
                {activeBgmTrack.mood}
              </span>
            </div>

            <div className="mt-1.5 grid grid-cols-3 gap-1.5">
              {DUNGEON_BGM_TRACKS.map((track) => {
                const isPlaying = audioStatus.bgmPlaying && audioStatus.bgmTheme === track.id;
                return (
                  <button
                    key={track.id}
                    type="button"
                    data-testid={`settings-bgm-${track.id}`}
                    aria-pressed={isPlaying}
                    onClick={() => void audioEngine.previewBgm(track.id)}
                    className={`rounded-full border-2 px-2 py-1.5 text-center text-[10px] font-extrabold transition-colors ${
                      isPlaying
                        ? 'border-[#462c49] bg-[#b58cff]/45 text-[#23152a] shadow-[0_2px_0_#462c49]'
                        : 'border-[#462c49]/18 bg-[#f7ebd4]/85 text-[#462c49]'
                    }`}
                  >
                    <span className="block truncate">
                      {isPlaying ? '⏹ ' : '▶ '}
                      {track.shortLabel}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 2. Controls & Twin-Deck Camera */}
          <section className="rounded-2xl border-2 border-[#462c49]/18 bg-[#fff8ec] p-2.5">
            <h3 className="text-xs font-extrabold text-[#462c49]">🎮 操控与双层镜头</h3>

            {save && (
              <div className="mt-2 grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  data-testid="settings-control-mode-btn"
                  onClick={() => {
                    audioEngine.playFlipperClick();
                    onToggleControlMode();
                  }}
                  className="sticker-btn bg-[#f7ebd4] py-1.5 text-[11px] font-extrabold text-[#462c49]"
                >
                  {controlMode === 'one-hand' ? '☝️ 单手操控' : '🙌 双手操控'}
                </button>
                <button
                  type="button"
                  data-testid="settings-auto-skill-btn"
                  onClick={() => {
                    audioEngine.playFlipperClick();
                    onToggleAutoSkill();
                  }}
                  className={`sticker-btn py-1.5 text-[11px] font-extrabold ${
                    autoSkill ? 'bg-[#ffbe55] text-[#23152a]' : 'bg-[#f7ebd4] text-[#462c49]'
                  }`}
                >
                  ⚡ 自动放技：{autoSkill ? '开' : '关'}
                </button>
              </div>
            )}

            <div className="mt-2 grid grid-cols-3 gap-1.5">
              {CAMERA_MODE_OPTIONS.map((opt) => {
                const active = cameraMode === opt.mode;
                return (
                  <button
                    key={opt.mode}
                    type="button"
                    onClick={() => {
                      audioEngine.playFlipperClick();
                      onSelectCameraMode(opt.mode);
                    }}
                    className={`rounded-lg border px-1.5 py-1.5 text-center text-[10px] font-extrabold leading-tight ${
                      active
                        ? 'border-[#462c49] bg-[#ffbe55] text-[#23152a]'
                        : 'border-[#462c49]/20 bg-[#f7ebd4]/80 text-[#462c49]'
                    }`}
                  >
                    <div>{opt.label}</div>
                    <div className="mt-0.5 text-[8px] font-bold opacity-75">{opt.hint}</div>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => {
                audioEngine.playFlipperClick();
                onTogglePerfOverlay();
              }}
              className="mt-2 flex w-full items-center justify-between rounded-xl border border-[#462c49]/15 bg-[#f7ebd4]/70 px-2.5 py-1.5 text-[11px] font-extrabold text-[#462c49]"
            >
              <span>📊 战斗只读性能浮层</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[9px] ${
                  showPerfOverlay ? 'bg-[#5bd1a4] text-[#1d3a2f]' : 'bg-[#462c49]/15 text-[#462c49]'
                }`}
              >
                {showPerfOverlay ? '已开启' : '已关闭'}
              </span>
            </button>
          </section>

          {/* 3. PKP1. Save Code Export & Import */}
          <section className="rounded-2xl border-2 border-[#462c49]/22 bg-[#fff8ec] p-2.5">
            <h3 className="text-xs font-extrabold text-[#462c49]">📦 {zhCN.m4.saveCodeTitle}</h3>
            <p className="mt-0.5 text-[10px] leading-snug text-[#5a385e]/85">
              {zhCN.m4.saveCodeHint}
            </p>

            {/* Export Block */}
            <div className="mt-2 rounded-xl bg-[#f7ebd4]/75 p-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-extrabold text-[#462c49]">导出当前存档</span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    data-testid="settings-export-btn"
                    disabled={!save || exportBusy}
                    onClick={() => void handleGenerateExport()}
                    className="sticker-btn bg-[#ffbe55] px-2.5 py-1 text-[10px] font-extrabold text-[#23152a] disabled:opacity-50"
                  >
                    {exportBusy ? '生成中…' : '生成 PKP1.'}
                  </button>
                  {exportCode && (
                    <button
                      type="button"
                      data-testid="settings-copy-btn"
                      onClick={() => void handleCopyExport()}
                      className="sticker-btn bg-[#5bd1a4] px-2.5 py-1 text-[10px] font-extrabold text-[#1d3a2f]"
                    >
                      复制
                    </button>
                  )}
                </div>
              </div>
              {!save && (
                <p className="mt-1 text-[10px] font-semibold text-[#5a385e]/75">
                  尚未创建本地存档，领养初始宠后即可导出，或直接在下方导入已有存档码。
                </p>
              )}
              {exportCode && (
                <textarea
                  data-testid="settings-export-output"
                  readOnly
                  rows={3}
                  value={exportCode}
                  onFocus={(e) => e.currentTarget.select()}
                  className="mt-1.5 w-full rounded-lg border border-[#462c49]/25 bg-white p-1.5 font-mono text-[10px] leading-tight text-[#23152a]"
                />
              )}
              {exportMessage && (
                <p
                  data-testid="settings-export-msg"
                  className="mt-1 text-[10px] font-bold text-[#1f6248]"
                >
                  {exportMessage}
                </p>
              )}
            </div>

            {/* Import Block */}
            <div className="mt-2 rounded-xl bg-[#f7ebd4]/75 p-2">
              <label
                htmlFor="pkp1-import-textarea"
                className="block text-[11px] font-extrabold text-[#462c49]"
              >
                导入 PKP1. 存档码
              </label>
              <textarea
                id="pkp1-import-textarea"
                data-testid="settings-import-input"
                rows={3}
                value={importInput}
                onChange={(e) => {
                  setImportInput(e.target.value);
                  setImportError(null);
                  setPendingImport(null);
                }}
                placeholder="在此粘贴 PKP1. 开头的存档码（自动忽略换行与空格）"
                className="mt-1 w-full rounded-lg border border-[#462c49]/25 bg-white p-1.5 font-mono text-[10px] leading-tight text-[#23152a] placeholder:font-sans placeholder:text-[#5a385e]/50"
              />
              <div className="mt-1.5 flex items-center justify-between gap-2">
                <button
                  type="button"
                  data-testid="settings-validate-btn"
                  disabled={importBusy || !importInput.trim()}
                  onClick={() => void handleValidateImport()}
                  className="sticker-btn bg-[#b58cff] px-3 py-1 text-[10px] font-extrabold text-[#23152a] disabled:opacity-50"
                >
                  {importBusy ? '校验中…' : '校验并预览'}
                </button>
                {importInput && (
                  <button
                    type="button"
                    onClick={() => {
                      setImportInput('');
                      setImportError(null);
                      setPendingImport(null);
                    }}
                    className="text-[10px] font-bold text-[#5a385e]/75 underline"
                  >
                    清空输入
                  </button>
                )}
              </div>

              {importError && (
                <p
                  data-testid="settings-import-error"
                  className="mt-1.5 rounded-lg bg-[#ff7b6b]/20 px-2 py-1 text-[10px] font-extrabold text-[#9b1c1c]"
                >
                  ⚠️ {importError}
                </p>
              )}

              {pendingImport && (
                <div
                  data-testid="settings-import-preview"
                  className="mt-2 rounded-xl border-2 border-[#5bd1a4] bg-[#e9fbf3] p-2 text-[10px] text-[#1d3a2f]"
                >
                  <div className="font-extrabold">✅ CRC32 校验通过 · 存档预览</div>
                  <div className="mt-1 flex flex-wrap gap-x-2.5 gap-y-0.5 font-bold">
                    <span>⭐ {pendingImport.meta.starCoins} 星币</span>
                    <span>
                      📖 图鉴 {previewUnlockedCount}/{COLLECTIBLE_CREATURE_IDS.length}
                    </span>
                    <span>🏆 首通 {pendingImport.meta.firstClearFloors.length}/3 台</span>
                    {pendingImport.activeRun && (
                      <span>
                        ⚔️ 第 {pendingImport.activeRun.tableNumber} 台 阶段{' '}
                        {pendingImport.activeRun.stage}/3
                      </span>
                    )}
                  </div>
                  <div className="mt-2 flex gap-1.5">
                    <button
                      type="button"
                      data-testid="settings-confirm-import-btn"
                      onClick={handleConfirmImport}
                      className="sticker-btn flex-1 bg-[#5bd1a4] py-1.5 text-[11px] font-extrabold text-[#1d3a2f]"
                    >
                      确认覆盖导入
                    </button>
                    <button
                      type="button"
                      onClick={() => setPendingImport(null)}
                      className="sticker-btn bg-[#fff8ec] px-2.5 py-1.5 text-[11px] font-extrabold text-[#462c49]"
                    >
                      取消
                    </button>
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* 4. Updates, Diagnostics & Reset */}
          <section className="rounded-2xl border-2 border-[#462c49]/18 bg-[#fff8ec] p-2.5">
            <div className="flex items-center justify-between text-[11px] font-extrabold text-[#462c49]">
              <span>🛡️ 版本与增量更新</span>
              <span className="font-mono text-[10px] opacity-75">
                {updateState.currentBuildId ? updateState.currentBuildId.slice(0, 12) : 'dev'}
              </span>
            </div>
            <div className="mt-2 grid grid-cols-2 gap-1.5">
              <button
                type="button"
                disabled={updateState.checking}
                onClick={() => void updateManager.checkForUpdate(true)}
                className="sticker-btn bg-[#f7ebd4] py-1.5 text-[10px] font-extrabold text-[#462c49] disabled:opacity-60"
              >
                {updateState.checking ? zhCN.update.checking : zhCN.update.checkNow}
              </button>
              <button
                type="button"
                data-testid="settings-open-checklist-btn"
                onClick={() => {
                  audioEngine.playFlipperClick();
                  onClose();
                  onOpenChecklist();
                }}
                className="sticker-btn bg-[#f7ebd4] py-1.5 text-[10px] font-extrabold text-[#462c49]"
              >
                🔍 环境自检页
              </button>
            </div>

            {save && (
              <div className="mt-2 border-t border-[#462c49]/12 pt-2">
                {!confirmReset ? (
                  <button
                    type="button"
                    data-testid="settings-reset-btn"
                    onClick={() => setConfirmReset(true)}
                    className="w-full rounded-xl border border-[#ff7b6b]/55 bg-[#ff7b6b]/12 py-1.5 text-[10px] font-extrabold text-[#9b1c1c]"
                  >
                    🗑️ 重置本地存档
                  </button>
                ) : (
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      data-testid="settings-reset-confirm-btn"
                      onClick={() => {
                        setConfirmReset(false);
                        onResetSave();
                      }}
                      className="sticker-btn flex-1 bg-[#ff7b6b] py-1.5 text-[10px] font-extrabold text-[#fff8ec]"
                    >
                      确认清空全部进度
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmReset(false)}
                      className="sticker-btn bg-[#f7ebd4] px-3 py-1.5 text-[10px] font-extrabold text-[#462c49]"
                    >
                      取消
                    </button>
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
