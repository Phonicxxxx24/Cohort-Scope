'use client';

import React, { useEffect, useMemo, useRef } from 'react';
import {
  CandlestickSeries,
  ColorType,
  HistogramSeries,
  createChart,
  type CandlestickData,
  type HistogramData,
  type IChartApi,
  type ISeriesApi,
  type UTCTimestamp,
} from 'lightweight-charts';
import type { NormalizedOhlcvCandle } from '@/lib/analytics/types';

interface OhlcvCanvasChartProps {
  candles: NormalizedOhlcvCandle[];
  height?: number;
}

function normalizeAscCandles(
  raw: NormalizedOhlcvCandle[],
): NormalizedOhlcvCandle[] {
  const deduped = new Map<number, NormalizedOhlcvCandle>();
  for (const c of raw) {
    if (!Number.isFinite(c.time) || !Number.isFinite(c.close)) continue;
    const sec = c.time > 1_000_000_000_000 ? Math.floor(c.time / 1000) : Math.floor(c.time);
    deduped.set(sec, { ...c, time: sec });
  }
  return Array.from(deduped.values()).sort((a, b) => a.time - b.time);
}

export const OhlcvCanvasChart = React.memo(function OhlcvCanvasChart({
  candles,
  height = 240,
}: OhlcvCanvasChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleSeriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const volumeSeriesRef = useRef<ISeriesApi<'Histogram'> | null>(null);

  const sortedCandles = useMemo(() => normalizeAscCandles(candles), [candles]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const chart = createChart(container, {
      width: Math.max(container.clientWidth, 260),
      height,
      layout: {
        background: { type: ColorType.Solid, color: '#090C10' },
        textColor: '#848E9C',
        fontFamily: 'var(--font-jetbrains-mono), ui-monospace, monospace',
        fontSize: 11,
      },
      grid: {
        vertLines: { color: '#1F2636' },
        horzLines: { color: '#1F2636' },
      },
      crosshair: {
        vertLine: { color: '#2E3850', labelBackgroundColor: '#171C28' },
        horzLine: { color: '#2E3850', labelBackgroundColor: '#171C28' },
      },
      rightPriceScale: {
        borderColor: '#1F2636',
      },
      timeScale: {
        borderColor: '#1F2636',
        timeVisible: true,
        secondsVisible: false,
      },
    });

    const candleSeries = chart.addSeries(CandlestickSeries, {
      upColor: '#0ECB81',
      downColor: '#F6465D',
      wickUpColor: '#0ECB81',
      wickDownColor: '#F6465D',
      borderVisible: false,
    });

    const volumeSeries = chart.addSeries(HistogramSeries, {
      priceFormat: { type: 'volume' },
      priceScaleId: '',
    });

    volumeSeries.priceScale().applyOptions({
      scaleMargins: {
        top: 0.78,
        bottom: 0,
      },
    });

    chartRef.current = chart;
    candleSeriesRef.current = candleSeries;
    volumeSeriesRef.current = volumeSeries;

    let resizeTimer: ReturnType<typeof setTimeout> | null = null;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const nextWidth = Math.floor(entry.contentRect.width);
      if (nextWidth <= 0) return;

      if (resizeTimer) clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        chart.applyOptions({ width: nextWidth, height });
      }, 48);
    });

    observer.observe(container);

    return () => {
      if (resizeTimer) clearTimeout(resizeTimer);
      observer.disconnect();
      chart.remove();
      chartRef.current = null;
      candleSeriesRef.current = null;
      volumeSeriesRef.current = null;
    };
  }, [height]);

  useEffect(() => {
    const candleSeries = candleSeriesRef.current;
    const volumeSeries = volumeSeriesRef.current;
    const chart = chartRef.current;
    if (!candleSeries || !volumeSeries || !chart) return;

    const candleData: CandlestickData<UTCTimestamp>[] = sortedCandles.map((c) => ({
      time: c.time as UTCTimestamp,
      open: c.open,
      high: c.high,
      low: c.low,
      close: c.close,
    }));

    const volumeData: HistogramData<UTCTimestamp>[] = sortedCandles.map((c) => ({
      time: c.time as UTCTimestamp,
      value: c.volume,
      color: c.close >= c.open ? 'rgba(14, 203, 129, 0.35)' : 'rgba(246, 70, 93, 0.35)',
    }));

    candleSeries.setData(candleData);
    volumeSeries.setData(volumeData);

    if (candleData.length > 0) {
      chart.timeScale().fitContent();
    }
  }, [sortedCandles]);

  return (
    <div className="relative w-full overflow-hidden rounded border border-[#1F2636] bg-[#090C10]">
      <div
        ref={containerRef}
        style={{ height }}
        className="w-full"
        aria-label="Pool OHLCV candlestick and volume canvas"
      />
      {sortedCandles.length === 0 && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center font-mono text-xs text-[#848E9C]">
          No OHLCV candles available for this timeframe
        </div>
      )}
    </div>
  );
});
