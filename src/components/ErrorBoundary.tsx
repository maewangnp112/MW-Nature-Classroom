import React from 'react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'เกิดข้อผิดพลาดที่ไม่คาดคิด',
    };
  }

  componentDidCatch(error: Error) {
    console.error('Application ErrorBoundary:', error);
  }

  render() {
    if (this.state.hasError) {
      let friendly = this.state.message;
      try {
        const parsed = JSON.parse(this.state.message) as { error?: string };
        if (parsed.error) friendly = parsed.error;
      } catch {
        // plain message
      }

      return (
        <div className="min-h-screen bg-[#20372F] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-[#F9F6EB] border border-[#518E45]/45 rounded-xl p-8 space-y-4">
            <p className="text-xs font-mono tracking-wider text-[#518E45] font-semibold">
              แจ้งเตือนระบบ
            </p>
            <h2 className="text-2xl font-display font-semibold text-[#20372F]">
              ไม่สามารถแสดงผลส่วนนี้ได้ชั่วคราว
            </h2>
            <p className="text-sm text-[#20372F]/85 leading-relaxed break-words">
              {friendly}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 bg-[#518E45] text-white text-sm font-medium rounded-lg hover:bg-[#20372F] transition-colors"
            >
              โหลดหน้าใหม่
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
