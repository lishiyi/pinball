import { zhCN } from '../locales/zh-CN';

interface LandscapeGuardProps {
  visible: boolean;
}

export function LandscapeGuard({ visible }: LandscapeGuardProps) {
  return (
    <div
      data-testid="landscape-guard"
      role="dialog"
      aria-modal="true"
      aria-hidden={!visible}
      className="landscape-guard fixed inset-0 z-50 flex-col items-center justify-center bg-[#140b1c]/96 px-6 text-center text-[#fff5e4]"
    >
      <div className="cabinet-panel-gold max-w-sm px-6 py-5 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-[#f5d07a]/55 bg-[#160e1f]">
          <svg
            width="30"
            height="30"
            viewBox="0 0 32 32"
            fill="none"
            aria-hidden="true"
            className="text-[#ffe394]"
          >
            <rect
              x="7.5"
              y="3.5"
              width="13.5"
              height="24"
              rx="3.4"
              fill="#e8ba66"
              stroke="#1b0e24"
              strokeWidth="1.6"
            />
            <rect
              x="9.6"
              y="6.6"
              width="9.3"
              height="15.8"
              rx="1.5"
              fill="#231436"
              stroke="#1b0e24"
              strokeWidth="1.1"
            />
            <circle cx="14.2" cy="11.6" r="2" fill="#6ec8ff" />
            <path
              d="M11.6 18.8L14.2 20.2L16.8 18.8"
              stroke="#ffbe55"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle cx="14.2" cy="24.9" r="1.2" fill="#1b0e24" />
            <path
              d="M24.2 10.6C26.4 13 26.8 16.6 25.2 19.6C24.2 21.4 22.6 22.6 20.8 23.2"
              stroke="#5bd1a4"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
            <path
              d="M22.4 8.2L24.8 11L21.4 12"
              stroke="#8ef2cb"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>
        <h2 className="mt-2.5 text-base font-black text-[#ffe5a3]">{zhCN.landscape.title}</h2>
        <p className="mt-1.5 text-xs leading-relaxed font-semibold text-[#e8d8be]/85 text-balance">
          {zhCN.landscape.description}
        </p>
      </div>
    </div>
  );
}
