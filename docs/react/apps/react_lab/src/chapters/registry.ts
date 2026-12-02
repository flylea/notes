import type { ComponentType } from "react";
import { WhatIsReactDemo } from "./ch-01";
import { ReactAnatomyDemo } from "./ch-02";
import { FirstAppDemo } from "./ch-03";
import { JsxElementDemo } from "./ch-04";
import { CompositionDemo } from "./ch-05";
import { KeyedListDemo } from "./ch-06";
import { PureRenderDemo } from "./ch-07";
import { EventBubblingDemo } from "./ch-08";
import { StateSnapshotDemo } from "./ch-09";
import { ImmutableUpdatesDemo } from "./ch-10";
import { FormsDemo } from "./ch-11";
import { StateStructureDemo } from "./ch-12";
import { ReducerDemo } from "./ch-13";
import { ContextDemo } from "./ch-14";
import { RefAsPropDemo } from "./ch-15";
import { EffectSyncDemo } from "./ch-16";
import { EffectCleanupDemo } from "./ch-17";
import { CustomHookDemo } from "./ch-18";
import { SuspenseDemo } from "./ch-19";
import { ActionFormDemo } from "./ch-20";
import { TransitionDemo } from "./ch-21";

export const demos: Record<string, ComponentType> = {
  "01": WhatIsReactDemo,
  "02": ReactAnatomyDemo,
  "03": FirstAppDemo,
  "04": JsxElementDemo,
  "05": CompositionDemo,
  "06": KeyedListDemo,
  "07": PureRenderDemo,
  "08": EventBubblingDemo,
  "09": StateSnapshotDemo,
  "10": ImmutableUpdatesDemo,
  "11": FormsDemo,
  "12": StateStructureDemo,
  "13": ReducerDemo,
  "14": ContextDemo,
  "15": RefAsPropDemo,
  "16": EffectSyncDemo,
  "17": EffectCleanupDemo,
  "18": CustomHookDemo,
  "19": SuspenseDemo,
  "20": ActionFormDemo,
  "21": TransitionDemo,
};
