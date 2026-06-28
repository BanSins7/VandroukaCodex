import { NextRequest, NextResponse } from "next/server";
import { getPayload } from "payload";
import config from "@payload-config";

/**
 * GET /api/admin/stats
 * Возвращает агрегированную статистику для дашборда Payload Admin.
 * Доступен только из контекста Payload (проверка через Payload auth).
 */
export async function GET(req: NextRequest) {
  try {
    if (!process.env.PAYLOAD_SECRET?.trim() || !process.env.DATABASE_URL?.trim()) {
      return NextResponse.json({ error: "Payload admin is not configured." }, { status: 503 });
    }

    const payload = await getPayload({ config });
    const { user } = await payload.auth({ headers: req.headers });
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Параллельно запрашиваем все данные
    const [
      usersResult,
      verifiedResult,
      bannedResult,
      tripsResult,
      flaggedTripsResult,
      bookingsResult,
      pendingBookingsResult,
      messagesResult,
    ] = await Promise.all([
      // Всего пользователей
      payload.count({ collection: "app-users" }),
      // Подтверждённых
      payload.count({
        collection: "app-users",
        where: { is_verified: { equals: true } },
      }),
      // Заблокированных
      payload.count({
        collection: "app-users",
        where: { is_banned: { equals: true } },
      }),
      // Всего поездок
      payload.count({ collection: "app-trips" }),
      // Поездок на проверке
      payload.count({
        collection: "app-trips",
        where: { is_flagged: { equals: true } },
      }),
      // Всего бронирований
      payload.count({ collection: "app-bookings" }),
      // Ожидающих бронирований
      payload.count({
        collection: "app-bookings",
        where: { status: { equals: "pending" } },
      }),
      // Всего сообщений
      payload.count({ collection: "app-messages" }),
    ]);

    const allSubs = await payload.find({
      collection: "subscriptions",
      limit: 10000,
      pagination: false,
      where: { status: { equals: "active" } },
    });

    const subsByTier = { FREE: 0, PAID: 0, ESCORT: 0 };
    for (const sub of allSubs.docs) {
      const tier = sub.tier as keyof typeof subsByTier;
      if (tier in subsByTier) {
        subsByTier[tier]++;
      }
    }

    // Пользователи без активной подписки считаются FREE
    const usersWithSub = allSubs.totalDocs;
    subsByTier.FREE += Math.max(0, usersResult.totalDocs - usersWithSub);

    return NextResponse.json({
      totalUsers: usersResult.totalDocs,
      verifiedUsers: verifiedResult.totalDocs,
      bannedUsers: bannedResult.totalDocs,
      totalTrips: tripsResult.totalDocs,
      flaggedTrips: flaggedTripsResult.totalDocs,
      totalBookings: bookingsResult.totalDocs,
      pendingBookings: pendingBookingsResult.totalDocs,
      totalMessages: messagesResult.totalDocs,
      subscriptions: subsByTier,
    });
  } catch (err) {
    console.error("[admin/stats]", err);
    return NextResponse.json(
      { error: "Не удалось загрузить статистику" },
      { status: 500 }
    );
  }
}
