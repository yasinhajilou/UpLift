const { listAllRecords, deleteRecord } = require("../db/nocodb");
const User = require("./User");

function linkedIds(record, field) {
  if (!Object.hasOwn(record, field)) throw new Error(`Missing relationship field: ${field}`);
  const value = record[field];
  const links = Array.isArray(value) ? value : value == null ? [] : [value];
  return links.map((link) => {
    if (link?.Id == null) throw new Error(`Unexpected relationship data: ${field}`);
    return String(link.Id);
  });
}

async function deleteAccount(userId) {
  const id = String(userId);
  const tables = ["payments", "bookings", "favourites", "searches"];
  const rows = await Promise.all(tables.map((table) => listAllRecords(table, {
    sort: "Id",
    fields: table === "payments" ? "Id,user,booking" : "Id,user",
  })));

  const owned = rows.map((records) => records.filter((record) => {
    const users = linkedIds(record, "user");
    if (!users.includes(id)) return false;
    if (users.some((user) => user !== id)) throw new Error("A related record has multiple owners");
    return true;
  }));

  const bookingIds = new Set(owned[1].map((record) => String(record.Id)));
  const ownedPayments = new Set(owned[0]);
  for (const payment of rows[0]) {
    const bookings = linkedIds(payment, "booking");
    const linksToDeletedBooking = bookings.some((booking) => bookingIds.has(booking));
    if (linksToDeletedBooking && !ownedPayments.has(payment)) {
      if (linkedIds(payment, "user").length || bookings.some((booking) => !bookingIds.has(booking))) {
        throw new Error("A payment links to another account");
      }
      ownedPayments.add(payment);
    }
    if (ownedPayments.has(payment) && bookings.some((booking) => !bookingIds.has(booking))) {
      throw new Error("A payment links to another account's booking");
    }
  }

  owned[0] = [...ownedPayments];
  for (const [index, table] of tables.entries()) {
    for (const record of owned[index]) {
      await deleteRecord(table, record.Id).catch((err) => {
        if (err.status !== 404) throw err;
      });
    }
  }
  await User.remove(userId);
}

module.exports = { deleteAccount };
