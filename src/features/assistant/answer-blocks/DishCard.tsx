import { useState } from 'react';
import { m } from 'motion/react';
import { PiForkKnife, PiPath, PiStarFill } from 'react-icons/pi';
import { distanceLabel } from '../assistant-ux';
import type { AssistantAction, AssistantCard } from '../types';
import {
  directionsUrl,
  dishPhotos,
  openState,
  priceText,
  spokenDistance,
  spokenPrice,
} from './card-utils';

/** One listed dish: photo, name, posted price, stall and distance, why it was picked, two actions. */
export function DishCard({
  card,
  action,
  index,
  onNavigate,
}: {
  card: AssistantCard;
  action?: AssistantAction;
  index: number;
  onNavigate: (route: string) => void;
}) {
  const photos = dishPhotos(card);
  const [failed, setFailed] = useState(0);
  const photo = photos[failed];
  const open = openState(card);
  const price = priceText(card);
  const distance = distanceLabel(card.place?.distanceMeters);
  const directions = directionsUrl(card.place);
  const rating = card.place?.rating;
  const label = [
    card.title,
    spokenPrice(card) ?? price,
    card.subtitle ? `quầy ${card.subtitle}` : undefined,
    spokenDistance(card.place?.distanceMeters),
    open === undefined ? undefined : open ? 'đang mở' : 'ngoài giờ mở cửa',
  ]
    .filter(Boolean)
    .join(', ');
  return (
    <m.li
      role="listitem"
      className="sb-dc"
      aria-label={label}
      data-route={action?.route}
      tabIndex={-1}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, delay: index * 0.04, ease: [0.2, 0.8, 0.2, 1] }}
    >
      <div className="sb-dc-photo">
        {photo ? (
          <img
            key={photo.src}
            src={photo.src}
            alt={
              photo.illustrative
                ? `Ảnh minh hoạ món ${card.title}, không phải ảnh thực tế của quầy`
                : `Ảnh món ${card.title} do quầy đăng`
            }
            loading="lazy"
            decoding="async"
            onError={() => setFailed((i) => i + 1)}
          />
        ) : (
          <span className="sb-dc-photo-empty">
            <PiForkKnife aria-hidden="true" />
            <span>Chưa có ảnh</span>
          </span>
        )}
        {photo?.illustrative && <span className="sb-dc-photo-label">Ảnh minh hoạ</span>}
        {open !== undefined && (
          <span className={`sb-dc-open${open ? ' is-open' : ''}`}>
            {open ? 'Đang mở' : 'Ngoài giờ'}
          </span>
        )}
        {/* The posted price sits on the photo like a menu-board tag: the one figure people scan for. */}
        {price && <span className="sb-dc-price">{price}</span>}
      </div>
      <div className="sb-dc-body">
        <h4 className="sb-dc-name">{card.title}</h4>
        {(card.subtitle || distance) && (
          <p className="sb-dc-meta">
            {card.subtitle && <span className="sb-dc-stall">{card.subtitle}</span>}
            {distance && <span className="sb-dc-distance">{distance}</span>}
          </p>
        )}
        {(rating != null || Boolean(card.reasons?.length)) && (
          <div className="sb-dc-tags">
            {rating != null && (
              <span className="sb-dc-rating">
                <PiStarFill aria-hidden="true" className="sb-star" /> {rating.toFixed(1)}
                {card.place?.ratingCount ? <small> ({card.place.ratingCount})</small> : null}
              </span>
            )}
            {Boolean(card.reasons?.length) && (
              <ul className="sb-dc-reasons" aria-label="Lý do gợi ý">
                {card.reasons!.slice(0, 2).map((reason) => (
                  <li key={reason}>{reason}</li>
                ))}
              </ul>
            )}
          </div>
        )}
        {(action || directions) && (
          <div className="sb-dc-actions">
            {action && (
              <button
                type="button"
                className="sb-btn is-primary"
                onClick={() => onNavigate(action.route)}
              >
                {action.label || 'Xem quầy'}
              </button>
            )}
            {directions && (
              <a
                className="sb-dc-directions"
                href={directions}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Chỉ đường đến ${card.subtitle ?? card.title} (mở Google Maps)`}
                title="Chỉ đường"
              >
                <PiPath aria-hidden="true" />
                {!action && <span>Chỉ đường</span>}
              </a>
            )}
          </div>
        )}
      </div>
    </m.li>
  );
}
