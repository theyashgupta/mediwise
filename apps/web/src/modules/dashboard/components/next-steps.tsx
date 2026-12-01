import { Tabs as TabsPrimitive } from "radix-ui";
import { type ReactNode, useState } from "react";
import { Section } from "@/common/components/section";
import { useT } from "@/common/hooks/use-locale";
import { TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export type NextStepsTab = {
  value: string;
  label: string;
  count: number;
  source: string;
  note: string;
  body: ReactNode;
};

type NextStepsProps = {
  tabs: NextStepsTab[];
  vertical: boolean;
};

export function NextSteps({ tabs, vertical }: NextStepsProps) {
  const text = useT().dashboard;
  const [picked, setPicked] = useState<string>();
  const shown = tabs.filter(({ count }) => count > 0);
  if (!shown[0]) return null;
  const value = shown.some((tab) => tab.value === picked) ? picked : shown[0].value;
  const orientation = vertical ? "vertical" : "horizontal";
  return (
    <Section id="next-steps" title={text.nextSteps}>
      <TabsPrimitive.Root
        value={value}
        onValueChange={setPicked}
        orientation={orientation}
        className="group/tabs flex flex-col gap-3 lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-0 lg:rounded-xl lg:border lg:bg-card"
      >
        <TabsList className="h-auto w-full flex-wrap group-data-horizontal/tabs:h-auto justify-start gap-1 rounded-lg bg-muted p-1 lg:flex-col lg:items-stretch lg:self-stretch lg:rounded-none lg:border-r lg:bg-transparent lg:p-2">
          {shown.map((tab) => (
            <TabsTrigger
              key={tab.value}
              value={tab.value}
              className="h-auto min-h-11 max-w-full flex-none gap-2 rounded-md px-3 py-2 text-left font-normal whitespace-normal text-muted-foreground transition-colors data-[state=active]:bg-card data-[state=active]:font-medium data-[state=active]:text-foreground data-[state=active]:shadow-sm lg:min-h-10 lg:justify-between lg:data-[state=active]:bg-accent lg:data-[state=active]:shadow-none"
            >
              {tab.label}
              <span className="font-mono text-xs">{tab.count}</span>
            </TabsTrigger>
          ))}
        </TabsList>
        {shown.map((tab) => (
          <TabsContent
            key={tab.value}
            value={tab.value}
            className="overflow-hidden rounded-xl border bg-card text-base focus-visible:ring-[3px] focus-visible:ring-ring/50 lg:rounded-none lg:border-0 lg:bg-transparent lg:py-2"
          >
            <p className="px-4 pt-3 text-sm text-muted-foreground">{tab.source}</p>
            {tab.body}
            <p data-testid="next-steps-note" className="px-4 pb-3 text-sm text-muted-foreground">
              {tab.note}
            </p>
          </TabsContent>
        ))}
      </TabsPrimitive.Root>
    </Section>
  );
}
