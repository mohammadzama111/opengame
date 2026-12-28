import { Button } from 'open-design-ui-studio/button';
import { Slider } from 'open-design-ui-studio/slider';
import { useId, useState, type ReactNode } from 'react';
import { type GenerationOption } from '../../../shared/generation-options';
import { Input } from 'open-design-ui-studio/input';
import { useI18n } from '../i18n/I18n';

export function durationTicks(min: number, max: number): number[] {
  if (max <= min) return [min];
  const step = max - min > 30 ? 10 : 5;
  const ticks = [min];
  for (let t = Math.ceil((min + 1) / step) * step; t < max; t += step) {
    if (t - min >= 3 && max - t >= 5) ticks.push(t);
  }
  ticks.push(max);
  if (ticks.length > 5 && step === 5) ticks.splice(ticks.length - 2, 1);
  return ticks;
}

export function DurationControl({
  field,
  currentValue,
  inputId,
  inlineLabel,
  showInput = true,
  onCommit,
}: {
  field: GenerationOption;
  currentValue: number | undefined;
  inputId?: string;
  inlineLabel?: ReactNode;
  showInput?: boolean;
  onCommit: (next: number | undefined) => void;
}) {
  const { t, locale } = useI18n();
  const generatedId = useId();
  const [preview, setPreview] = useState<number | null>(null);
  const seconds = new Intl.NumberFormat(locale ?? 'en', { style: 'unit', unit: 'second', unitDisplay: 'narrow' });

  if (field.kind === 'choice') {
    return (
      <div className="om-option-pills om-parameter-choices" role="group" aria-label={t(field.label)}>
        {field.choices?.map(option => (
          <Button
            variant={currentValue === option.value ? 'secondary' : 'ghost'} size="sm"
            key={String(option.value)}
            className="om-option-pill"
            aria-pressed={currentValue === option.value}
            onClick={() => onCommit(Number(option.value))}
          >
            {typeof option.value === 'number' && option.value > 0 ? seconds.format(option.value) : t(option.value === -1 ? 'Auto' : option.label)}
          </Button>
        ))}
      </div>
    );
  }

  const min = field.min ?? 1;
  const max = field.max ?? 30;
  const step = field.step ?? 1;
  const displayValue = preview ?? currentValue;
  const sliderValue = displayValue ?? (typeof field.default === 'number' ? field.default : min);
  const ticks = durationTicks(min, max);

  return (
    <div className="om-duration-control">
      <div className="om-creation-row om-duration-header">
        {inlineLabel ?? <span className="om-duration-readout">{displayValue !== undefined ? seconds.format(displayValue) : t('Auto')}</span>}
        {showInput && <Input className="om-duration-input" id={inputId ?? generatedId}
            aria-label={t(field.label)}
            type="number"
            min={min}
            max={max}
            step={step}
            placeholder={t('Auto')}
            value={typeof displayValue === 'number' ? displayValue : ''}
            onChange={e => {
              setPreview(null);
              onCommit(e.target.value === '' ? undefined : Number(e.target.value));
            }}
          />}
      </div>
      <div className="om-duration-track">
        <Slider
          label={t(field.label)}
          min={min}
          max={max}
          step={step}
          value={sliderValue}
          onPreview={setPreview}
          onCommit={next => {
            setPreview(null);
            onCommit(next);
          }}
        />
      </div>
      <div className="om-duration-ticks">
        {ticks.map(tick => (
          <Button
            variant="plain"
            key={tick}
            className="om-duration-tick"
            data-active={displayValue === tick || undefined}
            style={{ left: max > min ? `${((tick - min) / (max - min)) * 100}%` : '0%' }}
            onClick={() => {
              setPreview(null);
              onCommit(tick);
            }}
          >
            <span className="om-duration-tick-dot" aria-hidden="true" />
            <span>{tick}</span>
          </Button>
        ))}
      </div>
    </div>
  );
}
