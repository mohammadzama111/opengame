import { useEffect, useRef } from 'react';
import { Button } from 'open-design-ui/button';
import { IconButton } from 'open-design-ui/icon-button';
import type { ChannelSummary } from '../../../../shared/channels';
import { Tooltip } from '../../components/ui/Tooltip';
import { useI18n } from '../../i18n/I18n';
import { RemixIcon } from '../../icons/RemixIcons';

type Props = {
  channel: ChannelSummary;
  onCopyText: (text: string, feedback: string) => Promise<void>;
  onDismiss: () => void;
};

export function FeishuStartGuide({ channel, onCopyText, onDismiss }: Props) {
  const { t } = useI18n();
  const guide = useRef<HTMLDivElement>(null);
  const name = channel.botIdentity?.botName?.trim() || channel.botIdentity?.botUsername?.trim();
  const app = channel.config.domain === 'lark' ? 'Lark' : t('Feishu');
  const example = t('Storyboard and create a 15-second product promo video');

  useEffect(() => {
    guide.current?.scrollIntoView?.({ block: 'nearest' });
  }, []);

  return (
    <div className="om-channel-owner-claim om-channel-start-guide" ref={guide}>
      <div className="om-channel-owner-claim-copy" role="status">
        <div>
          <strong>{name
            ? t('Search for “{name}” in {app} and send this message', { name, app })
            : t('Open your new bot in {app} and send this message', { app })}</strong>
          <p>{example}</p>
        </div>
      </div>
      <div className="om-channel-owner-claim-actions">
        <Button variant="plain" type="button" className="om-channels-tonal-btn"
          onClick={() => void onCopyText(example, t('Command copied'))}>
          <RemixIcon name="file-copy-line" size={14} />
          <span>{t('Copy example')}</span>
        </Button>
        <Tooltip label={t('Dismiss card')} side="top">
          <IconButton type="button" size="sm" aria-label={t('Dismiss card')}
            icon={<RemixIcon name="close-line" size={16} />} onClick={onDismiss} />
        </Tooltip>
      </div>
    </div>
  );
}
