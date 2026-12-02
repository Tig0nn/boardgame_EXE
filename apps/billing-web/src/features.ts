// Same four approved capabilities as the existing Native client. No gameplay paywall.
export const features = ['advanced_analysis','result_export','game_history','result_comparison'] as const
export type Feature = typeof features[number]
