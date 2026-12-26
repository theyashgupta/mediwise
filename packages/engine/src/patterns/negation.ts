export const negation = /\b(no|not|without|negative for|absence of|free of|nil)\b/i;
export const sentenceNegation = /\b(no|not|without|negative for|absence of)\b/i;
export const linkOnlyNegation =
  /\b(absent|none|neither|nor|never|negative|undetected|unlikely|excluded?|ruled? out|resolved|resolution|lacks?|devoid|free from|clear of|w\/o)\b|n't\b|-ve\b|\(-\)|:\s*(n|normal)$/i;
export const unassertedFinding =
  /\?|\b(previous(ly)?|prior|earlier|history|h\/o|r\/o|removed|removal|passed|indication|known case|suspected|non[- ]?fatty|non-visualisation)\b/i;
