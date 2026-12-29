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
      "Select the building on Plant map and choose Add room. Check its position and size, then set the temperature and allowed materials under Storage conditions.",
  },
  rack: {
    title: "Plan a rack",
    detail: "Inside a room",
    message:
      "How can I put a rack in a room and check the number of storage slots?",
    reply:
      "Select the room and choose Add rack. Set the bays, levels and slots per level. Check the capacity and the inherited storage conditions before reserving materials.",
  },
  slots: {
    title: "Check rack setup",
    detail: "Slots and restrictions",
    message:
      "How do I review rack capacity, storage restrictions and allowed materials?",
    reply:
      "Select the rack and check its bays, levels and slots per level. Review inherited settings and overrides under Storage conditions. Check the material reservations and equipment assignment before using the rack.",
  },
  handoff: {
    title: "Link this location",
    detail: "Machine and material",
    message:
      "How do I check which machine and materials belong at this handoff?",
    reply:
      "In Plant map, select this location and check Assigned equipment and Material at location. Add any missing materials in Materials first. Check that the selected materials match the operation.",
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
      "In People, compare the shift roster with the crew size for each machine. Use the skills matrix to mark qualified operators, then assign them. Open Gaps to see which shifts still need qualified operators.",
  },
  material: {
    title: "Set up a material",
    detail: "Container and storage",
    message:
      "How do I add a material and record its package size, unit and storage conditions?",
    reply:
      "Choose Add material. Enter its type, container, quantity per container, unit and storage conditions. Save it, then link it to a storage location and the relevant delivery or pickup point on Plant map.",
  },
  links: {
    title: "Check material links",
    detail: "Units and locations",
    message:
      "How can I check the material catalogue for inconsistent units and missing storage assignments?",
    reply:
      "Open Gaps to find unit and storage issues. In Materials, verify quantity and unit against the container label. On Plant map, check the storage location, delivery and pickup links for the same material.",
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
