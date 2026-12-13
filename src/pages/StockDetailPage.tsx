import React from 'react';
import { useParams } from 'react-router-dom';
import { StockResearchProfileView } from '../components/equity/StockResearchProfileView';

export function StockDetailPage() {
  const { symbol } = useParams<{ symbol: string }>();
  const target = symbol ? decodeURIComponent(symbol) : 'RELIANCE';

  return <StockResearchProfileView symbolOrIsin={target} showBackBar />;
}
