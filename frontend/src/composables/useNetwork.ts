/**
 * 网络信息 - 获取二维码、IP、令牌等
 */
import { ref } from 'vue';
import { api } from '../utils/api';
import type { NetworkInfo } from '../types/api';

const network = ref<NetworkInfo | null>(null);
const loading = ref(false);

async function loadNetwork(): Promise<void> {
  loading.value = true;
  try {
    const data = await api.get<{
      ipv4: string | null;
      ipv6: string | null;
      port: number;
      serverUrl: string;
      token: string;
      qrImageV4: string | null;
      qrImageV6: string | null;
    }>('/api/network');
    network.value = {
      ipv4: data.ipv4,
      ipv6: data.ipv6,
      port: data.port,
      serverUrl: data.serverUrl,
      token: data.token,
      qrImageV4: data.qrImageV4,
      qrImageV6: data.qrImageV6,
    };
  } catch {
    network.value = null;
  } finally {
    loading.value = false;
  }
}

export function useNetwork() {
  return { network, loading, loadNetwork };
}
