// Tutorial catalogue for the public Help Center (?help) and the in-app "?" HelpIcon.
//
// To add a tutorial: add an entry below. `video` is a file stem in public/tutorials/
// (<stem>.mp4 + optional <stem>.jpg poster); leave it out for a text-only guide.
// A step can carry `art: "<key>"` to show a small drawing from components/HelpArt.jsx.
// `id` is the deep-link key: <app url>?help=<id>

export const TUTORIAL_CATEGORIES = ["Getting started", "Jobs", "Bookings", "Vehicles", "Licence renewals"];

export const TUTORIALS = [
  {
    id: "new-workshop",
    title: "Set up a new workshop and take your first booking",
    category: "Getting started",
    module: "Workshop",
    summary: "Sign up, confirm your location, skip the welcome tour and add your first customer booking.",
    keywords: ["sign up", "signup", "register", "create account", "new workshop", "invite link", "trial", "location", "city", "country", "tour", "first booking"],
    video: "new-workshop",
    duration: "1:07",
    steps: [
      { title: "Open the sign-up form", text: "Workshops sign up through an invite link (it ends in ?ref= and a number). Opening it goes straight to the sign-up form." },
      { title: "Enter your details", text: "Type the workshop name, a username, a password and your phone number." },
      { title: "Confirm your location", text: "Click Auto-detect, then check the City and Country it fills in. Correct them if they are wrong." },
      { title: "Start the free trial", text: "Click the orange button. Your workspace takes a few seconds to load." },
      { title: "Skip the welcome tour", text: "A short tour appears for new workshops. Click Skip tour. You can replay it any time from the compass button at the bottom of the sidebar." },
      { title: "Add your first booking", text: "Open Bookings in the sidebar, click + Booking, fill in the customer, car and reason for the visit, then click Save Booking." },
    ],
    tips: ["New accounts get a 30-day free trial, no credit card needed."],
    related: ["booking-link", "invite-workshop"],
  },
  {
    id: "book-in-car",
    title: "Book a car in and follow the job on the board",
    category: "Jobs",
    module: "Workshop",
    summary: "Book a customer's car in with its number plate, create the job card and move it along the Jobs board.",
    keywords: ["book in", "book in car", "job", "job card", "plate", "registration", "reg", "customer", "new job", "pending", "start", "board", "kanban"],
    video: "book-in-car",
    duration: "1:35",
    steps: [
      { title: "Sign in and skip the tour", text: "Choose Workshop on the login screen, enter your username and password, and click Skip tour if it appears." },
      { title: "Click Book In Car", text: "The button is at the top of the Jobs board." },
      { title: "Look up the plate", text: "Type the number plate and click Look Up. A returning car shows its history and any open jobs." },
      { title: "Create the job", text: "Click Create New Job, then fill in make, model, customer name, phone, mileage and the customer's complaint." },
      { title: "Save and add photos", text: "Click Save & Take Photos. Take the 3 reference photos with the phone camera, or click Skip." },
      { title: "Find the job on the board", text: "Search the board by plate. The new job sits in the Pending column." },
      { title: "Start the work", text: "Click Start when work begins and the job moves to In Progress." },
    ],
    tips: ["Searching the board by plate is the quickest way to find a car among many jobs.", "A plate that already has an open job offers to continue it instead of creating a duplicate."],
    related: ["match-vehicle", "quotation-invoice-payment"],
  },
  {
    id: "match-vehicle",
    title: "Match a car to the vehicle database",
    category: "Vehicles",
    module: "Workshop",
    summary: "Link a job's car to the right entry in the vehicle database so you can browse spare parts that fit it.",
    keywords: ["match", "match vehicle", "link vehicle", "vehicle database", "vehicle code", "model", "spare parts", "fitment", "browse parts", "spare shop"],
    video: "match-vehicle",
    duration: "1:24",
    steps: [
      { title: "Open the job", text: "Search the Jobs board for the plate and open the job card. Click Later if it asks for vehicle photos." },
      { title: "Click Link vehicle", text: "If the car was booked in with a loose model name such as BMW F30, the job card shows Link vehicle to browse spare parts." },
      { title: "Review the suggestions", text: "The Match Vehicle Model screen lists database vehicles, closest match first." },
      { title: "Narrow the list", text: "Type the model or code in the search box." },
      { title: "Pick the right car", text: "Tap a vehicle and compare its photos with the customer's car." },
      { title: "Confirm", text: "Click Confirm. The job now carries the vehicle code and shows how many spare parts fit." },
    ],
    tips: ["This button only appears for workshops linked to a spare shop.", "Once a job is linked, the button is replaced by the matched vehicle and its parts count."],
    related: ["book-in-car"],
  },
  {
    id: "supplier-quote",
    title: "Send a parts quotation request to a supplier",
    category: "Jobs",
    module: "Workshop",
    summary: "Ask a supplier for prices on the parts a job needs, by WhatsApp, with a link they use to reply.",
    keywords: ["supplier", "quotation", "quote", "parts request", "send quote", "send to supplier", "whatsapp", "prices", "parts quotation", "reply link", "quoting"],
    video: "supplier-quote",
    duration: "1:30",
    steps: [
      { title: "Open the job", text: "Search the Jobs board for the plate and open the job card. Click Later if it asks for vehicle photos." },
      { title: "Click Parts Quotation", text: "Then click Send Quote to open the Send to Supplier window." },
      { title: "List the parts", text: "Type each part you need and press Enter. Each one is added to the job as well." },
      { title: "Choose the supplier", text: "Pick a supplier from your list, or type a phone number." },
      { title: "Add a note (optional)", text: "Use the custom note for anything urgent, such as needed by tomorrow morning." },
      { title: "Check the message", text: "The preview shows the car, plate and parts list. The supplier also gets a link to reply with their prices." },
      { title: "Send it", text: "Click Send via WhatsApp. The request is saved in the send history and the job moves to Quoting." },
      { title: "Follow up", text: "In the send history, use Copy Link to share the reply link again, or Enter Quote to type in a price the supplier gave you." },
    ],
    tips: ["Copy Message sends the same text another way, for example by email.", "Every request stays in the send history, so you can see what was asked and when."],
    related: ["book-in-car", "match-vehicle"],
  },
  {
    id: "quotation-invoice-payment",
    title: "Quote parts and labour, get customer approval, invoice and payment",
    category: "Jobs",
    module: "Workshop",
    summary: "Build a quotation with parts and labour, send the customer an approval link, then turn it into an invoice and record the payment.",
    keywords: ["quotation", "quote", "parts", "labour", "labor", "oil", "antifreeze", "approve", "approval", "approval link", "customer approve", "deposit", "invoice", "convert to invoice", "payment", "record payment", "paid", "stock", "create new part", "mark accepted"],
    video: "quotation-invoice-payment",
    duration: "2:40",
    steps: [
      { title: "Open Parts Quotation", text: "Search the Jobs board for the plate, open the job card and click Parts Quotation." },
      { title: "Add a part you stock", text: "Click + Part and search, for example oil. Click your saved part, set the quantity, then click Add Part." },
      { title: "Add a part that is not in stock yet", text: "Search for it, click Create New Part, enter the name, your cost and your selling price, then Create & Select. Set the quantity and click Add Part. It is saved for next time." },
      { title: "Add labour", text: "Click + Labour, type the work and your rate, then click Add Labour. The table shows the parts subtotal, labour subtotal and the total." },
      { title: "Create the quotation", text: "Click Create Quotation for Customer. Check the customer, the lines and the dates, then click Create Quote." },
      { title: "Send it for approval", text: "Click Send for Approval, then Generate Approval Link. Copy the link or send it to the customer by WhatsApp. The customer needs no login." },
      { title: "The customer approves", text: "On their phone the customer sees every line and the total, ticks the terms box and clicks Approve & Confirm. They can also Decline." },
      { title: "See the result", text: "The quotation now shows Customer Approved this quotation, with the date and time." },
      { title: "Make the invoice", text: "Click Mark Accepted, then Convert to Invoice. Everything is pre-filled from the quotation. Check it and click Create Invoice." },
      { title: "Record the payment", text: "Click Record Payment. The amount, method and date are filled in. Change them if needed, then click Confirm Payment. The job shows Fully Paid." },
    ],
    tips: [
      "The approval window may have a deposit message pre-filled. If you keep it, the customer must upload proof of payment and tick the box before they can approve. Clear the message if you do not need a deposit.",
      "Click Quick Invoice to skip the quotation when the customer has already agreed the price.",
      "You can change a line on the quotation with Edit, or start a new version with New Quote.",
    ],
    related: ["book-in-car", "supplier-quote"],
  },
  {
    id: "service-reminders",
    title: "Bring customers back with service reminders",
    category: "Bookings",
    module: "Workshop",
    summary: "Set a next-service reminder on a job, then send the customer a ready-written WhatsApp message when it is due.",
    keywords: ["reminder", "service reminder", "next service", "service due", "follow up", "return customers", "recall", "mileage", "km", "whatsapp", "overdue"],
    video: "service-reminders",
    duration: "1:15",
    steps: [
      { title: "Open the job", text: "Search the Jobs board for the plate and open the job card." },
      { title: "Open Next service reminder", text: "At the bottom of the job menu, click Next service reminder." },
      { title: "Choose when", text: "Click +3, +6 or +12 months, or pick any date. You can also set a mileage: the form shows the car's current km, so +5,000 or +10,000 is one click." },
      { title: "Check the details", text: "The customer's name and phone are filled in from the job. Add a note if you like, then click Save reminder." },
      { title: "See all reminders", text: "Open Service Reminders in the sidebar. They are sorted into Overdue, Due in the next 30 days, and Later." },
      { title: "Send the WhatsApp", text: "When it is time, click WhatsApp. The message to the customer is already written, and the reminder is marked as sent." },
      { title: "Finish", text: "After the customer has been serviced, click Done. Finished reminders move to Done / dismissed, where you can reopen them." },
    ],
    tips: ["Click Send again if the customer does not answer.", "You can also add a reminder by hand with + Add reminder, for a customer who was not booked in through a job."],
    related: ["book-in-car", "time-and-profit"],
  },
  {
    id: "time-and-profit",
    title: "Track mechanic time, technician pay and job profit",
    category: "Jobs",
    module: "Workshop",
    summary: "Time the work with a start/stop clock, record what you pay each technician per labour item, and see the real profit of every job.",
    keywords: ["time", "timer", "clock", "hours", "mechanic", "technician", "pay", "wage", "piecework", "profit", "margin", "labour cost", "report", "performance", "per hour"],
    video: "time-and-profit",
    duration: "1:23",
    steps: [
      { title: "Open Time & profit", text: "On the job, click Time & profit." },
      { title: "Start the timer", text: "Type the mechanic's name and click Start timer. The clock runs while the mechanic works, and each mechanic can have their own timer." },
      { title: "Stop it", text: "Click Stop timer when the work is done." },
      { title: "Forgot the timer?", text: "Add the time by hand with the hours and minutes boxes." },
      { title: "Record technician pay", text: "For each labour item, choose who did it and type what you pay them. It shows how much you keep on that item. Click Save technician pay." },
      { title: "Read the job profit", text: "Profit is sales minus parts cost minus technician pay. It also shows what an hour of labour earns." },
      { title: "See the Report", text: "Open Admin, then WS Report. Choose a period to see total profit, each mechanic's hours and pay, and your best jobs." },
    ],
    tips: ["Mechanics only see the timer. The money (pay and profit) is hidden from them.", "Add cost prices to parts so the profit is accurate. A warning shows when parts have none."],
    related: ["quotation-invoice-payment", "service-reminders"],
  },
  {
    id: "booking-link",
    title: "Share a booking link with customers",
    category: "Bookings",
    module: "Workshop",
    summary: "Create a link customers use to book online by scanning their licence disc, and see what they see.",
    keywords: ["booking link", "customer booking", "online booking", "share link", "licence disc", "scan", "generate link", "whatsapp", "qr code", "book online"],
    video: "booking-link",
    duration: "0:52",
    steps: [
      { title: "Open Bookings", text: "Click Bookings in the sidebar." },
      { title: "Generate the link", text: "In the Customer Booking Link box, click Generate Booking Link." },
      { title: "Copy or share it", text: "Click Copy and paste the link into a message, your website or a QR code. On a phone, Share sends it by WhatsApp or SMS." },
      { title: "The customer opens the link", text: "They see your workshop's Online Booking page and scan their licence disc with the camera, or pick a photo from their gallery. No typing needed." },
      { title: "They finish the booking", text: "They add a few details and choose a date, and the booking is sent to you." },
      { title: "Confirm it", text: "Their bookings appear in your Bookings list for you to confirm." },
    ],
    tips: ["You only generate the link once. It stays the same, so you can use it everywhere.", "Plates cannot be typed in by hand. The licence disc scan fills in the car details."],
    related: ["invite-workshop", "new-workshop"],
  },
  {
    id: "invite-workshop",
    title: "Invite another workshop",
    category: "Getting started",
    module: "Workshop",
    summary: "Share your personal invite link with another workshop owner so their sign-up is credited to you.",
    keywords: ["invite", "referral", "refer", "share", "ref", "friend", "another workshop", "invite link", "free trial"],
    video: "invite-workshop",
    duration: "0:44",
    steps: [
      { title: "Open Bookings", text: "The Invite Another Workshop box is on the Bookings page." },
      { title: "Copy or share your link", text: "Click Copy, or Share on a phone, and send it to the other workshop owner." },
      { title: "They open your link", text: "It takes them straight to the sign-up form for a 30-day free trial." },
      { title: "They sign up", text: "They fill in their workshop details and start the trial." },
      { title: "You get the credit", text: "When they sign up with your link, the system records that they came from you." },
    ],
    tips: ["Only the main workshop account shows the invite link."],
    related: ["new-workshop", "booking-link"],
  },
  {
    id: "drive-documents",
    title: "Keep customer documents in your own Google Drive",
    category: "Licence renewals",
    module: "Licence agents and workshops",
    summary: "Put ID, passport and other papers in your own Google Drive, share them only with the people who need them, and save the link in VelGenius.",
    keywords: ["google drive", "drive", "document", "documents", "id", "passport", "visa", "permit", "proof of address", "licence", "license", "renewal", "change of ownership", "link", "share", "restricted", "upload", "popia", "privacy"],
    steps: [
      { title: "Open your Google Drive", text: "Go to drive.google.com, or open the Google Drive app on your phone. Sign in with the Google account your business uses." },
      { title: "Make the folders", text: "Click New, then New folder, and name it Customer documents. Inside it, make one folder for each customer. In the customer's folder, make one called Personal documents and one for each of their cars, named with the number plate.", art: "folders" },
      { title: "Add the customer's papers", text: "Put the customer's own papers, such as ID, passport and proof of address, in Personal documents. Put the car's papers in the folder with its number plate. In the phone app, tap + and then Scan or Upload.", art: "files" },
      { title: "Share with the right person only", text: "Right-click the file (on a phone, tap the three dots) and choose Share. Add the email address of the person who needs it, as Viewer. Leave General access on Restricted. Never choose Anyone with the link.", art: "share" },
      { title: "Copy the link", text: "Choose Copy link in the same window. Copying the link does not give anyone else access." },
      { title: "Paste it in VelGenius", text: "Open the licence renewal or change of ownership, paste the link beside the right document and click Save link. Add the expiry date if the document has one.", art: "paste" },
      { title: "Clean up when the job is done", text: "When the licence is ready and you no longer need the papers, delete them from Google Drive and empty the trash." },
    ],
    tips: [
      "If View says you need access, sign in with the email address that was added in Share, or ask the owner of the file to add you.",
      "If two customers have the same name, add the last 4 digits of the phone number to the folder name.",
      "Share single files, not the whole Customer documents folder. Anyone who can open that folder sees every customer's papers.",
      "In the customer's document list, only the licence disc photo is uploaded to VelGenius. Every other document there is saved as a Google Drive link.",
    ],
    related: [],
  },
];

export const tutorialById = (id) => TUTORIALS.find(t => t.id === id) || null;

// Public deep link to a tutorial (or to the Help Center home when no id is given).
export const helpUrl = (id) => {
  const base = `${window.location.origin}${window.location.pathname}`;
  return id ? `${base}?help=${encodeURIComponent(id)}` : `${base}?help`;
};

// Where a tutorial's video / poster live. BASE_URL honours VITE_BASE_PATH.
export const videoSrc = (stem) => `${import.meta.env.BASE_URL}tutorials/${stem}.mp4`;
export const posterSrc = (stem) => `${import.meta.env.BASE_URL}tutorials/${stem}.jpg`;

// Ranked search: every query word must appear somewhere; title/keyword hits outrank step text.
export function searchTutorials(query, category = "All") {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const pool = TUTORIALS.filter(t => category === "All" || t.category === category);
  if (!words.length) return pool;
  return pool
    .map(t => {
      const title = t.title.toLowerCase();
      const kw = t.keywords.join(" ").toLowerCase();
      const summary = t.summary.toLowerCase();
      const steps = t.steps.map(s => `${s.title} ${s.text}`).join(" ").toLowerCase();
      let score = 0;
      for (const w of words) {
        const hit = (title.includes(w) ? 8 : 0) + (kw.includes(w) ? 5 : 0) + (summary.includes(w) ? 3 : 0) + (steps.includes(w) ? 1 : 0);
        if (!hit) return { t, score: 0 };
        score += hit;
      }
      return { t, score };
    })
    .filter(r => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .map(r => r.t);
}
