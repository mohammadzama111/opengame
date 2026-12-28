import { isCloudGoProvider, isModelRunnableOnProvider } from '../../../shared/gateway';
import { NB3_FLAGSHIP_MODEL } from '../../../shared/signup-grant';
import type { useMediaCatalog } from './useMediaCatalog';

export function showNb3LiteNotice(
  signedIn: boolean,
  plan: string | undefined,
  catalog: ReturnType<typeof useMediaCatalog>['catalog'] | null,
): boolean {
  if (!signedIn || plan === 'free') return true;
  const providers = catalog?.status.providers ?? [];
  const gateway = providers.find(item => item.id === 'opendesign') ?? providers[0];
  if (gateway && isCloudGoProvider(gateway) && catalog?.models.some(model =>
    model.provider === gateway.id && model.modelId === NB3_FLAGSHIP_MODEL && isModelRunnableOnProvider(model, providers)
  )) return false;
  return plan === 'go' || gateway?.mediaEntitlement === 'not-included';
}
