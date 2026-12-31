import { useState } from 'react';
import type { SaveLoadIssue } from '../game/saveManager';
import { GameIcon } from './GameIcon';
import { copyTextToClipboard } from './uiUtils';

interface SaveRecoveryBannerProps {
  issue: SaveLoadIssue;
  onDismiss: () => void;
}

export function SaveRecoveryBanner({ issue, onDismiss }: SaveRecoveryBannerProps) {
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'failed'>('idle');

  const headline =
    issue.kind === 'unsupported_version'
      ? `检测到不兼容的高版本存档（v${issue.detectedVersion ?? '?'}），原始数据已自动备份`
      : '检测到旧存档损坏或格式异常，原始数据已自动备份';

  const handleCopy = () => {
    void copyTextToClipboard(issue.rawBackup).then((ok) => {
      setCopyStatus(ok ? 'copied' : 'failed');
    });
  };

  return (
    <div
      role="alert"
      data-testid="save-recovery-banner"
      className="mx-auto mt-2 w-[calc(100%-24px)] max-w-[460px] shrink-0 rounded-2xl border-2 border-[#ffbe55]/75 bg-[#2e1624] px-3 py-2.5 text-[#fff5e4] shadow-md"
    >
      <div className="flex items-start gap-2">
        <GameIcon name="warn" size={16} className="mt-0.5" />
        <div className="min-w-0 flex-1">
          <div className="text-xs font-extrabold text-[#ffe394]">{headline}</div>
          <p className="mt-1 text-[11px] leading-snug text-[#e8d8be]/90">
            开启新游戏会覆盖主存档位，但不会清除异常备份。可复制备份数据留存，或在设置中直接粘贴
            PKP1. 存档码或有效备份 JSON 尝试恢复。
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              data-testid="copy-corrupt-backup-btn"
              onClick={handleCopy}
              className="arcade-btn arcade-btn-brass inline-flex min-h-[34px] items-center gap-1 px-2.5 py-1 text-[11px] font-black"
            >
              <GameIcon name={copyStatus === 'copied' ? 'check' : 'clipboard'} size={13} />
              <span>
                {copyStatus === 'copied'
                  ? '已复制备份'
                  : copyStatus === 'failed'
                    ? '复制失败（已存于本地备份）'
                    : '复制备份数据'}
              </span>
            </button>
            <button
              type="button"
              data-testid="dismiss-save-issue-btn"
              onClick={onDismiss}
              className="arcade-btn arcade-btn-plum min-h-[34px] px-2.5 py-1 text-[11px] font-extrabold"
            >
              知晓并继续
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
