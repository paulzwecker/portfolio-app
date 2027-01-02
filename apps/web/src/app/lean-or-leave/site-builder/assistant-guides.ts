// The same editable prompts are useful in the private chat and in the
// disconnected demo. Only the demo answers them with these local instructions.
const guides = {
  building: {
    title: "Plan a building",
    detail: "Position and footprint",
    message:
      "How do I add a building around my equipment without enclosing unrelated machines?",
    reply:
      "Choose Building in Blocks. The outline shows the nearest free space and uses at most one eighth of the plant area. Resize the building on the map to include the machines you want. Moving a building also moves its contents.",
  },
  room: {
    title: "Plan a room",
    detail: "Inside a building",
    message:
      "How can I add a storage room to a building and specify its storage conditions?",
    reply:
      "Select the building on Plant map and choose Add room. Drag it into position and check its dimensions under Floor plan. Set the temperature and allowed material properties under Storage conditions. Racks inherit these settings.",
  },
  gate: {
    title: "Draw a room gate",
    detail: "Wall, position and width",
    message: "How do I draw, move or resize a gate in this room?",
    reply:
      "Open Gates in the room settings. Choose Draw gate and click a wall, or use Add gate for an automatic position. Drag the gate along the walls or change its wall, centre position and width in Gates. The centre is measured from the left on horizontal walls or from the top on vertical walls.",
  },
  rack: {
    title: "Plan a rack",
    detail: "Inside a room",
    message:
      "How can I put a rack in a room and check the number of storage slots?",
    reply:
      "Select the room and choose Add rack. Under Rack layout, set bays, levels and slots per level. Capacity follows the layout. Open Usage & conditions to set up storage or handoffs.",
  },
  slots: {
    title: "Check rack setup",
    detail: "Slots and restrictions",
    message:
      "How do I set up delivery, pickup or Kanban for individual levels and slots?",
    reply:
      "Front view opens when you select a rack. Reopen it with the button on the left edge of the settings panel. Select the entire rack, a bay or a level, then click slots to add or remove them. In Usage & conditions choose Delivery, Pickup or Kanban. Leave equipment open for shared delivery and pickup, first come, first served. Kanban needs one material per assignment and can supply several machines.",
  },
  buffer: {
    title: "Set up floor storage",
    detail: "Capacity and handoffs",
    message:
      "How do I set the capacity of this floor buffer and use it for delivery or pickup?",
    reply:
      "Select the buffer and set its capacity in slots. Open Usage and choose Delivery or Pickup. Assign a machine only for a dedicated buffer. Shared buffers serve equipment first come, first served. Search for materials to restrict the buffer to specific inputs or outputs. Choose Storage for ordinary floor space. For Kanban, select a rack or one of its slots instead.",
  },
  handoff: {
    title: "Link this location",
    detail: "Machine and material",
    message:
      "How do I check which machine and materials belong at this handoff?",
    reply:
      "In Plant map, select this location and check Assigned equipment and Material at location. An equipment assignment is optional. Shared delivery and pickup work first come, first served. Shared Kanban supplies one material to several machines.",
  },
  equipment: {
    title: "Define equipment",
    detail: "Type, capacity and crew",
    message:
      "What do I need to record when setting up a new machine in Equipment?",
    reply:
      "Select the equipment type and use a unique name. Then check crew size and the maximum batch size or rated speed against your records. Add the recipe in Recipes & BOM and record changeover times separately.",
  },
  operations: {
    title: "Start a process",
    detail: "Product and operations",
    message: "How do I build a first process from the equipment on my map?",
    reply:
      "In Processes, choose New product. Define the operation and its material output, then approve suitable equipment and connect the operations through their material flows.",
  },
  process: {
    title: "Check process links",
    detail: "Operations and flows",
    message:
      "How do I check the current process for missing handoffs and equipment links?",
    reply:
      "Trace the product from input to output. Check each operation's approved equipment and each pair of connected operations. In Backlog, Check process reviews the current diagram for missing links.",
  },
  crew: {
    title: "Check shift coverage",
    detail: "Skills and assignments",
    message:
      "How do I check shift coverage and close gaps in machine qualifications?",
    reply:
      "In People, compare the shift roster with the crew size for each machine. In the matrix, click through In training, Qualified, Assigned and Empty. Open a profile to assign a trainee alongside a qualified operator. Open Gaps to see which shifts still need qualified operators. In chat, try “Add an operator on early shift.”",
  },
  warehouseTeam: {
    title: "Staff the warehouse",
    detail: "Shift roster and vehicle skills",
    message:
      "How do I set up warehouse staff and check who can drive each vehicle?",
    reply:
      "Open People → Warehouse. Convert planned positions to profiles or start a new roster with Add person. Add vehicles in Transport vehicles. Select a shift. Click a cell for In training, again for Qualified and once more for Assigned. Assign trainees in their profile. Only available vehicles count towards coverage. Open Gaps to review missing coverage by shift. To update a profile, use its code and an exact vehicle name, for example “Qualify W002 for Forklift 01.”",
  },
  labTeam: {
    title: "Staff the lab",
    detail: "Shifts and device skills",
    message: "How do I add lab staff to shifts and assign them to devices?",
    reply:
      "Open People → Lab. Create profiles from the shift totals or choose Add person for a new roster. Register devices under Lab equipment. A cell cycles through In training, Qualified, Assigned and Empty. Trainees need a qualified colleague. Open Gaps to review coverage by shift. Lab process blocks still use shift headcounts. Try “Add a lab technician on night shift.”",
  },
  fleet: {
    title: "Check vehicle availability",
    detail: "Capacity and status",
    message:
      "How do I track vehicle availability and bring fleet capacity into a plan?",
    reply:
      "Set each vehicle’s status and pallet slots under Transport vehicles. New plans follow the available fleet and its smallest slot count. In an existing plan, choose Use available fleet in Plan → Flow settings to link both values. Editing either number sets both values for the plan. Check drivers separately. Locked plans keep their settings. In chat, use a qualified driver’s code and the exact vehicle name, for example “Return Forklift 01 to service and assign W001 to it.”",
  },
  devices: {
    title: "Set up lab equipment",
    detail: "Availability and location",
    message: "How do I connect a lab device to a lab on the map?",
    reply:
      "Choose Add device in Lab equipment, set its status and select Lab on map. Only available devices assigned to a lab count towards its station limit. New plans follow tracked devices. For an existing plan, link the limit in Plan → Flow settings when one value fits all labs. A locked plan keeps its limit. Try “Add lab device Bench C” or “Set Test bench B to maintenance.”",
  },
  shifts: {
    title: "Check shift settings",
    detail: "Roster counts and breaks",
    message: "How do I change shift counts and production breaks?",
    reply:
      "In Shift settings, add a shift model or edit department totals by shift. Use the Shift model and team column to assign people. Model cards and person rows let you override absence. A linked number leads to its roster. Add, move or remove people there to change the total. Open the shift under Absence to override the rate for Production, Warehouse or Lab. Individual profiles override team settings. Try “Set absence for Warehouse early shift to 5%” or “Set Planning early shift to 2.”",
  },
  library: {
    title: "Build a base recipe",
    detail: "Materials, steps and machine versions",
    message:
      "How do I build a recipe once and adapt it on more than one machine?",
    reply:
      "Open Recipe library and choose the equipment type. Choose New recipe, then pick the output or create it here. Add inputs under Bill of materials and timed steps under Procedure. Save the base. On a machine, choose Recipes & BOM → New recipe and select a base recipe for its equipment type. Use on creates a local copy. Edits to this copy only affect that machine.",
  },
  fit: {
    title: "Find matching storage",
    detail: "Properties and loaded dimensions",
    message:
      "How do I find storage slots and other materials with the same requirements?",
    reply:
      "Open a material and enter the loaded dimensions under Carrier & load. In Storage requirements, set the temperature limits and select material properties. Storage fit lists matching locations and similar materials. The counts describe nominal slots. Different materials can share the same candidates and current stock is excluded.",
  },
  material: {
    title: "Set up a material",
    detail: "Container and storage",
    message:
      "How do I add a material and record its package size, unit and storage conditions?",
    reply:
      "Choose Add material. Enter its type, container, quantity per container and unit. In Carrier & load, enter the empty carrier weight and loaded height. Gross weight follows the net contents. Add other pack sizes with their supplier variation. Set Storage requirements and inspect Storage fit. Save it, then select a rack or buffer on Plant map. Set its usage and link the material to the relevant delivery or pickup.",
  },
  links: {
    title: "Check material links",
    detail: "Units and locations",
    message:
      "How can I check the material catalogue for inconsistent units and missing storage assignments?",
    reply:
      "Open Gaps to find unit and storage issues. In Materials, verify quantity and unit against the container label. Select the Used by count to open linked recipes and locations. On Plant map, check room conditions, rack reservations and the delivery and pickup assignments for the same material.",
  },
  route: {
    title: "Check production routes",
    detail: "Before the first order",
    message:
      "How do I check whether a product has a complete production route for planning?",
    reply:
      "Open Processes and trace the product to its final operation. Check the assigned machines, approved machine pairs, inputs, outputs and processing times. Return to Plan and open Orders once a route is available.",
  },
  orders: {
    title: "Plan an order",
    detail: "Demand and capacity",
    message: "How do I plan a customer order and check for capacity conflicts?",
    reply:
      "In Plan, open Orders. Check the route, quantity and due date before adding demand. Schedule the order and inspect Capacity for overlapping equipment or crew reservations.",
  },
  filmRolls: {
    title: "Track individual film rolls",
    detail: "Sample, handoff and release",
    message:
      "Can a film roll move to the freezer or tape line while the lab is still testing it?",
    reply:
      "In Orders, open Film production trial for a film order using resin in tray crates. Enable Track individual film rolls. Use Top and bottom film to set a permitted roll length from 1,000 to 2,500 m. Enter whole numbers without grouping. Film metres per day at 0 keeps the recipe. A rate such as 12000 or 24000 also adjusts resin demand to three tray crates per day for this order. Set Wrap roll and Label roll in minutes. Rolls needed within the Direct transfer window go to tape. Others go to the freezer. Under Simulate → Replay → Lot tracking → Film production, compare the roll’s destination, arrival and lab release. Transport can overlap testing. The tape line needs both delivery and release before it can use the roll.",
  },
  filmCampaign: {
    title: "Plan film campaigns",
    detail: "Paper changes and tape supply",
    message: "How do I reduce paper changes without starving the tape line?",
    reply:
      "In Orders, open Film production trial. Enable Track individual film rolls and then Plan film campaigns. For Film sequence, choose Alternate to make a top film followed by a bottom film. Choose Fixed sets to group the top films first, then the bottom films. Enter Films per set for each side. Adaptive sets can shorten the group when the tape line needs film soon. Set Minimum tape lead in minutes. Allow different resin batches only for compatible films with the same resin system. Tape roll change sets the minutes between rolls. Compare the paper changes and the wait for film under Simulate → Replay → Lot tracking.",
  },
  filmReuse: {
    title: "Use returned film",
    detail: "Remainder limits and change time",
    message: "When does reusing a returned film roll save production time?",
    reply:
      "In Materials → Handling & delivery, check Minimum remainder and Remainder unit for each film. In Orders → Film production trial, enable Track individual film rolls, Plan film campaigns and Use returned film. Check before mixing can skip a resin batch if released rolls in the freezer cover all planned films for that batch. With partial coverage, preparation can start later because it waits for this check. Manual mixer bookings stay in place. Leave the option off to check after mixing. Set Remnant change in minutes per roll mounted. Under Film reuse policy, Prefer remnants uses compatible rolls with the least outtime left first. Allow different resin batches permits partial reuse in whole tape rolls. Otherwise both films must come from the same batch and cover the full run. Save time compares the coating and any mixing time saved with extra waits for transport and thawing plus the time to change rolls.",
  },
  dynamicMaterials: {
    title: "Reallocate released materials",
    detail: "Reservations after film reuse",
    message: "How can later batches use materials freed by reusing film rolls?",
    reply:
      "In Plan → Schedule → Flow settings, enable Reallocate released materials under Warehouse transport. This applies to the whole plan. Set up Use returned film on the relevant orders. Skipping a film run frees its paper. Check before mixing can also free mixer inputs when returned rolls cover the entire batch. Later batches can use released stock. In Materials → Handling & delivery, supplier lead time places the commitment before receipt. The purchase review window starts the request earlier. Only uncommitted purchases can shrink by whole containers. Confirmed orders stay fixed, even if delayed. In Simulate → Results, open Material reallocation to compare changes with the original reservations.",
  },
  filmRun: {
    title: "Check a film run",
    detail: "Resin use and interruptions",
    message: "How do I trace resin use during a film line stop?",
    reply:
      "In Orders, open Film production trial for a film order. Set Extra staging time for the other recipe inputs and Container change for each switch within the batch. In Flow settings, choose the film line under Technical stop and enter the start and duration. Under Simulate → Replay → Lot tracking, select a Film run and open Inputs and resin draws. Compare the draws before and after the interruption. Coating pauses while outtime continues. Reset film trial restores the order defaults. Select No outage to remove the separate machine stop.",
  },
  filmSupply: {
    title: "Trace resin to the film line",
    detail: "Withdrawal, thawing and outtime",
    message: "How do I test a late resin pickup for a film order?",
    reply:
      "Open Simulate → Replay → Lot tracking and select a film order. Expand Film supply trial. Timed filling already tracks pallets. For other recipes, enable Use pallet supply. Set Pickup delay to add a wait after the actual request. Earlier withdrawal brings the planned request forward when every film run is booked. Compare the planned and actual request with each pallet’s freezer exit and remaining outtime. A quality hold prevents withdrawal. The last pallet must reach the line before film production can start.",
  },
  resinQuality: {
    title: "Trace a resin hold",
    detail: "Pallets, transit and quarantine",
    message: "How do I test a quality hold during resin filling?",
    reply:
      "Enable timed filling for the mixer recipe. Open Simulate → Replay → Lot tracking and select a lot with its mixer and pack shown. In Resin quality trial, choose Simulate a quality hold. Extra feedback time delays the decision after inspection. Compare Mixer, At pickup, In transit and In freezer. Departed pallets finish their trip. Local stock and transported stock stay quarantined until you choose a clearance scenario. Reset quality trial restores the inspection result.",
  },
  simulation: {
    title: "Prepare a comparison",
    detail: "Experiment and baseline",
    message: "How do I compare a change with the current plan in Simulate?",
    reply:
      "Start with a saved plan and check the input data. Choose one change for the trial, use the same orders in both cases and compare throughput, queues and on-time delivery. Check the uncertainty before interpreting a difference.",
  },
  data: {
    title: "Review plant data",
    detail: "Values and sources",
    message:
      "How do I check missing master data and record the source of a measured value?",
    reply:
      "Open Model check to locate missing fields. In Master data, choose the item and edit the value, then select its origin and record your source before applying the change.",
  },
} as const;

export function guide(topic: keyof typeof guides) {
  const { title, detail, message } = guides[topic];
  return { kind: "guide" as const, title, detail, message };
}

export function previewGuide(message: string) {
  return Object.values(guides).find((g) => g.message === message.trim())?.reply;
}
