export const zhCN = {
  app: {
    name: '地牢萌弹',
    subtitle: 'Poko Pinball Dungeon',
    milestoneBadge: 'M0 真机基础壳',
  },
  landscape: {
    title: '请将手机转回竖屏',
    description: '《地牢萌弹》专为竖屏单手/双手弹珠台设计，横屏时已自动暂停。',
  },
  update: {
    titleDelta: '发现新版本，增量资源已就绪',
    titleSw: '发现引擎更新，点击即可生效',
    action: '立即更新',
    applying: '更新中…',
    checkNow: '检查增量更新',
    checking: '检查中…',
  },
  iosInstall: {
    title: '添加到 iPhone 主屏幕获得全屏手感',
    body: '点击 Safari 底部分享按钮 →「添加到主屏幕」即可隐藏地址栏全屏游玩。注意：主屏幕 PWA 与 Safari 浏览器存档相互独立，后续可使用 PKP1. 存档码一键迁移。',
  },
  m0: {
    tabChecklist: '真机验收',
    tabStagePreview: '台面安全区',
    audioSectionTitle: 'Web Audio 音频解锁与合成试听',
    audioHint:
      '首次触摸任意按钮解锁音频；切后台返回后再次触摸会自动恢复（支持 interrupted / ambient）。',
    btnUnlock: '点此解锁音频',
    btnUnlocked: '音频已解锁',
    btnBumper: '蘑菇弹跳',
    btnFlipper: '挡板挥拍',
    btnCoin: '星星币',
    btnCapture: '爱心捕获',
    btnBgmOn: '停止测试 BGM',
    btnBgmOff: '播放测试 BGM',
    envSectionTitle: 'PWA / 安全区 / 增量缓存自检',
    stagePreviewHint:
      '以下画框严格按 min(availW/360, availH/tableH) 等比内接居中；轻触左右半区可试测无延迟触控与挡板音效。',
    leftZone: '左挡板触控区',
    rightZone: '右挡板 / 发射槽区',
  },
} as const;
