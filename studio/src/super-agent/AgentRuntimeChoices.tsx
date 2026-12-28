import { Button } from 'open-design-ui/button';
import type { AgentRuntimeInfo } from '../../../shared/agent-runtimes';
import { localEngineName } from '../../../shared/local-agent-turn';
import { Select } from '../components/ui/Select';
import { useI18n } from '../i18n/I18n';
import { RemixIcon } from '../icons/RemixIcons';
import type { LocalAgentChoice } from './useLocalAgent';

export function AgentRuntimeChoices({ localAgent, runtimes, activeRuntime, selectRuntime, close }: {
  localAgent?: LocalAgentChoice;
  runtimes?: AgentRuntimeInfo[];
  activeRuntime?: AgentRuntimeInfo;
  selectRuntime: (runtime: AgentRuntimeInfo) => void;
  close: () => void;
}) {
  const { t } = useI18n();
  if (localAgent) {
    const available = localAgent.agents.filter(a => a.status === 'ready');
    const unavailable = localAgent.agents.filter(a => a.status !== 'ready');
    return <>
      {available.length > 0 && <div className="om-sa-runtime-pills" role="group" aria-label={t('Execution runtime')}>
        <Button variant="plain" type="button" className="om-sa-runtime-pill"
          aria-pressed={!localAgent.selected} data-active={!localAgent.selected || undefined}
          onClick={() => localAgent.select()}>
          <RemixIcon name="cloud-line" size={13} />
          <span>{t('Cloud models')}</span>
        </Button>
        {available.length === 1 ? (
          <Button variant="plain" type="button" className="om-sa-runtime-pill"
            aria-pressed={Boolean(localAgent.selected)} data-active={Boolean(localAgent.selected) || undefined}
            onClick={() => { localAgent.select(available[0].engine); close(); }}>
            <RemixIcon name="computer-line" size={13} />
            <span>{t('Local Agent')} · {localEngineName[available[0].engine]}</span>
          </Button>
        ) : (
          <Select label={t('Local Agent')} appearance="boxed" modal={false}
            value={localAgent.selected ?? ''} options={[
              { value: '', label: t('Local Agent'), disabled: true },
              ...available.map(({ engine }) => ({ value: engine, label: localEngineName[engine] })),
            ]}
            onCommit={value => {
              const agent = available.find(a => a.engine === value);
              if (agent) { localAgent.select(agent.engine); close(); }
            }}
          />
        )}
      </div>}
      {unavailable.length > 0 && <div className="om-sa-runtime-pills">
        <span className="text-step-11 text-text-2">{unavailable.map(({ engine, status }) =>
          localEngineName[engine] + ' · ' + (status === 'signed_out' ? t('Signed out on this device') : t('Not installed on this device'))
        ).join(' · ')}</span>
      </div>}
    </>;
  }
  if (!runtimes || !(runtimes.length > 1 || (activeRuntime && activeRuntime.kind !== 'local-direct'))) return null;
  return <div className="om-sa-runtime-pills" role="group" aria-label={t('Execution runtime')}>
    {runtimes.map(rt => {
      const selected = activeRuntime?.id === rt.id;
      const icon = rt.kind === 'local-bridge' ? 'link' : rt.kind === 'remote-service' ? 'plug-line' : 'computer-line';
      return <Button key={rt.id} variant="plain" type="button" className="om-sa-runtime-pill"
        aria-pressed={selected} data-active={selected || undefined} disabled={rt.status === 'disabled'}
        onClick={() => selectRuntime(rt)}>
        <RemixIcon name={icon} size={13} />
        <span>{t(rt.name)}</span>
        <span className="om-sa-runtime-pill-dot" data-online={rt.status === 'online' || undefined} aria-hidden="true" />
      </Button>;
    })}
  </div>;
}

export function LocalModelPicker({ choice, disabled }: { choice: LocalAgentChoice; disabled?: boolean }) {
  const { t } = useI18n();
  const models = choice.agents.find(a => a.engine === choice.selected)?.models;
  if (!models?.length) return null;
  const levels = models.find(m => m.id === choice.model)?.reasoning ?? [];
  return <>
    <span className="om-sa-active-mode-pill">
      <Select appearance="boxed" modal={false} className="om-sa-mode-select" label={t('Model')}
        value={choice.model ?? ''} disabled={disabled}
        options={[{ value: '', label: t('Default') }, ...models.map(m => ({ value: m.id, label: m.label }))]}
        onCommit={choice.setModel}
      />
    </span>
    {levels.length > 0 && <span className="om-sa-active-mode-pill">
      <Select appearance="boxed" modal={false} className="om-sa-mode-select" label={t('Reasoning')}
        value={choice.reasoning ?? ''} disabled={disabled}
        options={[{ value: '', label: t('Default') }, ...levels.map(level => ({ value: level, label: t(level) }))]}
        onCommit={choice.setReasoning}
      />
    </span>}
  </>;
}

export function LocalSessionNotice({ choice }: { choice: LocalAgentChoice }) {
  const { t } = useI18n();
  const device = choice.bound;
  if (!device) return null;
  const ready = choice.agents.find(a => a.status === 'ready');
  const reason = device.status === 'signed_out' ? t('Signed out on this device')
    : device.status === 'not_installed' ? t('Not installed on this device')
    : device.status === 'unsupported' ? t('Update the local agent')
    : device.status === 'offline' ? t('Network unavailable')
    : device.status === 'quota_exceeded' ? t('Subscription limit reached')
    : device.status === 'disabled' ? t('Local agent disabled') : undefined;
  return <div className="om-card-stack">
    <div className="text-step-12 text-text-2" role="status">
      {t('This chat runs on {device} with {agent}.', { device: device.deviceName, agent: localEngineName[device.engine] })}
      {reason && <span> {reason}.</span>} {t('New chats use the latest project files without the old messages.')}
    </div>
    <div className="om-sa-runtime-pills">
      <Button type="button" variant="plain" onClick={() => choice.newChat?.()}>{t('New cloud chat')}</Button>
      {ready && <Button type="button" variant="plain" onClick={() => choice.newChat?.(ready.engine)}>{t('New local chat on this device')}</Button>}
    </div>
  </div>;
}
