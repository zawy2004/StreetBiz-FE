import { AssistantVendorResults } from '../AssistantVendorResults';
import type { AssistantAction, AssistantCard, AssistantLayout } from '../types';
import { blockOrder, type BlockKind } from './card-utils';
import { DishCarousel } from './DishCarousel';
import { NoticeBlock } from './NoticeBlock';
import { QueueList } from './QueueList';
import { StatGrid } from './StatGrid';
import './answer-blocks.css';

/**
 * Draws typed result cards by kind, in the order the server's layout suggests. The role never picks a
 * component; it only limits the actions (already filtered by `safeRoute`).
 */
export function AnswerBlocks({
  cards,
  actions,
  layout,
  onNavigate,
  onMoreDishes,
}: {
  cards: AssistantCard[];
  actions: AssistantAction[];
  layout?: AssistantLayout | null;
  onNavigate: (route: string) => void;
  onMoreDishes?: () => void;
}) {
  const of = (kind: BlockKind) => cards.filter((c) => c.kind === kind);
  return (
    <div className="sb-blocks">
      {blockOrder(layout).map((kind) => {
        const group = of(kind);
        if (!group.length) return null;
        switch (kind) {
          case 'notice':
            return group.map((card, i) => (
              <NoticeBlock key={`notice-${i}`} card={card} actions={actions} onNavigate={onNavigate} />
            ));
          case 'dish':
            return (
              <DishCarousel
                key="dish"
                cards={group}
                actions={actions}
                onNavigate={onNavigate}
                onMore={onMoreDishes}
              />
            );
          case 'stall':
            return <AssistantVendorResults key="stall" cards={group} actions={actions} onNavigate={onNavigate} />;
          case 'stat':
            return <StatGrid key="stat" cards={group} actions={actions} onNavigate={onNavigate} />;
          case 'queue_item':
            return (
              <QueueList
                key="queue"
                cards={group}
                actions={actions}
                onNavigate={onNavigate}
                ranked={layout === 'priority_list'}
              />
            );
        }
      })}
    </div>
  );
}

/** Loading placeholder shaped like what is coming: three dish cards for food, else text lines. */
export function BlocksSkeleton({ dishes }: { dishes: boolean }) {
  if (!dishes)
    return (
      <div className="sb-skeleton" role="status" aria-label="Đang soạn câu trả lời">
        <span />
        <span />
        <span />
      </div>
    );
  return (
    <div className="sb-dishes-skeleton" role="status" aria-label="Đang tìm món phù hợp">
      {[0, 1, 2].map((i) => (
        <span key={i} className="sb-dc-ghost">
          <span />
          <span />
          <span />
        </span>
      ))}
    </div>
  );
}
