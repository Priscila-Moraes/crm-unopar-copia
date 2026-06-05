'use client';

import { useState, useEffect, useCallback, use } from 'react';
import Image from 'next/image';
import { QrCode, RefreshCw, Check, Loader2, MessageSquare, ShieldCheck } from 'lucide-react';

type Params = { id: string };

function getQRCodeImageSrc(value: string) {
  return value.startsWith('data:') ? value : `data:image/png;base64,${value}`;
}

export default function ScanPage({ params }: { params: Promise<Params> }) {
  const { id } = use(params);
  const [qrData, setQrData] = useState<{ value: string; connected: boolean; name?: string } | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  const fetchQRCode = useCallback(async () => {
    try {
      setIsLoading(true);
      setError(null);
      const res = await fetch(`/api/public/whatsapp/connect/${id}`);
      const result = await res.json();
      
      if (!res.ok) throw new Error(result.error || 'Erro ao carregar QR Code');
      
      setQrData(result.data);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setIsLoading(false);
    }
  }, [id]);

  useEffect(() => {
    fetchQRCode();
  }, [fetchQRCode, retryCount]);

  // Poll for status if not connected
  useEffect(() => {
    if (!qrData || qrData.connected) return;

    const interval = setInterval(async () => {
      try {
        const res = await fetch(`/api/public/whatsapp/connect/${id}`);
        const result = await res.json();
        if (result.data?.connected) {
          setQrData(result.data);
          clearInterval(interval);
        }
      } catch (err) {
        // Silently ignore polling errors
      }
    }, 5000);

    return () => clearInterval(interval);
  }, [id, qrData]);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-dark-bg flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md bg-white dark:bg-dark-card rounded-3xl shadow-xl overflow-hidden border border-slate-200 dark:border-white/10">
        <div className="p-8 border-b border-slate-100 dark:border-white/5 text-center">
          <div className="w-16 h-16 rounded-2xl bg-green-500/10 flex items-center justify-center mx-auto mb-4">
            <MessageSquare className="w-8 h-8 text-green-500" />
          </div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Conectar WhatsApp</h1>
          <p className="text-slate-500 mt-2">
            {qrData?.name ? `Instância: ${qrData.name}` : 'Siga as instruções abaixo'}
          </p>
        </div>

        <div className="p-8 flex flex-col items-center">
          {qrData?.connected ? (
            <div className="text-center py-4">
              <div className="w-20 h-20 rounded-full bg-green-500/10 flex items-center justify-center mx-auto mb-6">
                <Check className="w-10 h-10 text-green-500" />
              </div>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white mb-2">Conectado com Sucesso!</h2>
              <p className="text-slate-500">
                Seu WhatsApp já está vinculado ao CRM. Você já pode fechar esta aba.
              </p>
            </div>
          ) : isLoading && !qrData ? (
            <div className="py-12 text-center">
              <Loader2 className="w-10 h-10 text-primary-500 animate-spin mx-auto mb-4" />
              <p className="text-slate-500">Gerando QR Code seguro...</p>
            </div>
          ) : error ? (
            <div className="py-8 text-center">
              <div className="w-16 h-16 rounded-full bg-red-500/10 flex items-center justify-center mx-auto mb-4">
                <RefreshCw className="w-8 h-8 text-red-500" />
              </div>
              <p className="text-red-500 font-medium mb-4">{error}</p>
              <button
                onClick={() => setRetryCount(c => c + 1)}
                className="px-6 py-2 bg-primary-500 text-white rounded-xl font-medium hover:bg-primary-600 transition-colors"
              >
                Tentar novamente
              </button>
            </div>
          ) : (
            <>
              <div className="bg-white p-4 rounded-2xl shadow-inner border border-slate-100 mb-6">
                {qrData?.value ? (
                  <Image
                    src={getQRCodeImageSrc(qrData.value)}
                    alt="WhatsApp QR Code"
                    width={256}
                    height={256}
                    unoptimized
                    className="w-64 h-64"
                  />
                ) : (
                  <div className="w-64 h-64 flex items-center justify-center bg-slate-50 rounded-xl">
                    <Loader2 className="w-8 h-8 text-slate-300 animate-spin" />
                  </div>
                )}
              </div>

              <div className="space-y-4 w-full">
                <div className="flex items-start gap-3 bg-slate-50 dark:bg-white/5 p-4 rounded-2xl">
                  <div className="w-6 h-6 rounded-full bg-primary-500 text-white text-xs flex items-center justify-center shrink-0 mt-0.5">1</div>
                  <p className="text-sm text-slate-600 dark:text-slate-300">Abra o <b>WhatsApp</b> no seu celular</p>
                </div>
                <div className="flex items-start gap-3 bg-slate-50 dark:bg-white/5 p-4 rounded-2xl">
                  <div className="w-6 h-6 rounded-full bg-primary-500 text-white text-xs flex items-center justify-center shrink-0 mt-0.5">2</div>
                  <p className="text-sm text-slate-600 dark:text-slate-300">Toque em <b>Menu</b> ou <b>Configurações</b> e selecione <b>Aparelhos Conectados</b></p>
                </div>
                <div className="flex items-start gap-3 bg-slate-50 dark:bg-white/5 p-4 rounded-2xl">
                  <div className="w-6 h-6 rounded-full bg-primary-500 text-white text-xs flex items-center justify-center shrink-0 mt-0.5">3</div>
                  <p className="text-sm text-slate-600 dark:text-slate-300">Toque em <b>Conectar um aparelho</b> e aponte para o QR Code acima</p>
                </div>
              </div>

              <button
                onClick={() => setRetryCount(c => c + 1)}
                className="mt-8 flex items-center gap-2 text-sm font-medium text-primary-500 hover:text-primary-600 transition-colors"
              >
                <RefreshCw className="w-4 h-4" />
                Atualizar QR Code
              </button>
            </>
          )}
        </div>
        
        <div className="p-4 bg-slate-50 dark:bg-white/5 flex items-center justify-center gap-2 text-[10px] text-slate-400 uppercase tracking-widest font-semibold">
          <ShieldCheck className="w-3 h-3" />
          Conexão Segura e Criptografada
        </div>
      </div>
      
      <p className="mt-8 text-sm text-slate-400">
        ZapCRM &copy; 2026 - Sistema de Auditoria Universitária
      </p>
    </div>
  );
}
