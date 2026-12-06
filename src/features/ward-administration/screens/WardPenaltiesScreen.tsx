import { AppHeader, Screen } from '@/components/layout';
import { WardGate } from '../components/WardGate';
import { PenaltyReceiptsPanel } from '../components/finance/PenaltyReceiptsPanel';
import { TreasuryPanel } from '../components/finance/TreasuryPanel';
import { UnpaidPenaltiesPanel } from '../components/finance/UnpaidPenaltiesPanel';

/**
 * "Tiền phạt & Kho bạc": the ward's side of fines, apart from rent. A household pays a fine into
 * the State Treasury, not to the ward. The page leads with every fine still unpaid (who to remind,
 * by when), then the receipts households sent, then the Treasury's own statement to match them
 * against. Rent owed stays on "Công nợ thuê ô".
 */
export function WardPenaltiesScreen() {
  return (
    <WardGate>
      <Screen width="wide">
        <AppHeader
          title="Tiền phạt & Kho bạc"
          subtitle="Hộ nộp tiền phạt vào Kho bạc Nhà nước, phường không thu. Phường theo dõi khoản chưa nộp, kiểm tra biên lai hộ gửi và đối chiếu bảng kê của Kho bạc."
        />
        <UnpaidPenaltiesPanel />
        <PenaltyReceiptsPanel alwaysShow />
        <TreasuryPanel />
      </Screen>
    </WardGate>
  );
}
