import type { BillerAdapter } from '../application/biller-adapter';
import { AquaCoAdapter } from './aquaco.adapter';
import { ElectroCoAdapter } from './electroco.adapter';
import { TopUpNetAdapter } from './topupnet.adapter';

// A new biller needs one adapter, one line here and its database rows.
const ADAPTERS: Record<string, new (baseUrl: string) => BillerAdapter> = {
  electroco: ElectroCoAdapter,
  aquaco: AquaCoAdapter,
  topupnet: TopUpNetAdapter,
};

export class BillerAdapterFactory {
  constructor(private readonly urls: Record<string, string>) {}

  // The admin can only register a biller whose adapter exists in the code.
  has(adapterKey: string): boolean {
    return adapterKey in ADAPTERS && adapterKey in this.urls;
  }

  create(adapterKey: string): BillerAdapter {
    const Adapter = ADAPTERS[adapterKey];
    const url = this.urls[adapterKey];
    if (!Adapter || !url) {
      throw new Error(`No adapter configured for biller: ${adapterKey}`);
    }
    return new Adapter(url);
  }
}
