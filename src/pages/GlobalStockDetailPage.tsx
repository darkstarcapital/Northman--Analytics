import React from 'react';
import { useParams } from 'react-router-dom';
import { GlobalStockResearchProfileView } from '../components/equity/GlobalStockResearchProfileView';

export function GlobalStockDetailPage() {
  const { symbol } = useParams<{ symbol: string }>();
  const target = symbol ? decodeURIComponent(symbol) : 'AAPL';
  return <GlobalStockResearchProfileView symbol={target} showBackBar={true} />;
}
