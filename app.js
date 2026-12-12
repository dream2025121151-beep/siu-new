
import { createClient } from
  "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

import { SUPABASE_URL, SUPABASE_KEY } from "./config.js";

const db = createClient(SUPABASE_URL, SUPABASE_KEY);

// Các phần tử giao diện
const $ = (id) => document.getElementById(id);

const messageForm = $("messageForm");
const messagesList = $("messagesList");
const searchInput = $("searchInput");
const sortSelect = $("sortSelect");
const messageCount = $("messageCount");
const sendButton = $("sendButton");
const charCount = $("charCount");
const toastBox = $("toast");

let messages = [];
let isAdmin = false;
let visibleLimit = 10;

// Thông báo
function toast(message) {
  toastBox.textContent = message;
  toastBox.classList.remove("hidden");

  setTimeout(() => {
    toastBox.classList.add("hidden");
  }, 3000);
}

// Tạo mã nhận diện trình duyệt
function getVoterToken() {
  let token = localStorage.getItem("goc-loi-nhan-voter");

  if (!token) {
    token = crypto.randomUUID();
    localStorage.setItem("goc-loi-nhan-voter", token);
  }

  return token;
}

// Chống chèn HTML vào nội dung
function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  })[char]);
}

// Định dạng thời gian
function formatDate(date) {
  return new Date(date).toLocaleString("vi-VN");
}

// Tải lời nhắn
async function loadMessages() {
  messagesList.innerHTML =
    '<div class="empty-state">Đang tải lời nhắn...</div>';

  const { data, error } = await db
    .from("messages")
    .select("id,name,content,created_at,likes_count,pinned,hidden")
    .order("created_at", { ascending: false })
    .limit(500);

  if (error) {
    messagesList.innerHTML =
      '<div class="empty-state">Lỗi Supabase: ' +
      escapeHTML(error.message) +
      '</div>';

    console.error("Supabase error:", error);
    toast("Lỗi tải dữ liệu!");
    return;
  }

  messages = data || [];
  renderMessages();
  updateStats();
}

// Hiển thị lời nhắn
function renderMessages() {
  const keyword = searchInput.value.trim().toLowerCase();
  const sort = sortSelect.value;

  let filtered = messages.filter((item) => {
    const matches =
      item.name.toLowerCase().includes(keyword) ||
      item.content.toLowerCase().includes(keyword);

    return matches && (isAdmin || !item.hidden);
  });

  if (sort === "popular") {
    filtered.sort((a, b) => b.likes_count - a.likes_count);
  } else if (sort === "pinned") {
    filtered.sort((a, b) => Number(b.pinned) - Number(a.pinned));
  } else {
    filtered.sort(
      (a, b) => new Date(b.created_at) - new Date(a.created_at)
    );
  }

  messageCount.textContent = `${filtered.length} lời nhắn`;

  const displayed = filtered.slice(0, visibleLimit);

  if (!displayed.length) {
    messagesList.innerHTML =
      '<div class="empty-state">Chưa có lời nhắn nào. Hãy là người đầu tiên nhé! 💜</div>';
    $("loadMoreButton").classList.add("hidden");
    return;
  }

  messagesList.innerHTML = displayed.map((item) => `
    <article class="message-card">
      <div class="message-top">
        <span class="message-name">
          ${escapeHTML(item.name)}
        </span>
        <span class="message-date">
          ${escapeHTML(formatDate(item.created_at))}
        </span>
      </div>

      ${item.pinned ? '<span class="pinned-label">📌 Đã ghim</span>' : ""}
      ${item.hidden ? '<span class="pinned-label">🙈 Đang ẩn</span>' : ""}

      <p class="message-content">${escapeHTML(item.content)}</p>

      <div class="message-actions">
        <button class="action-btn" data-action="like" data-id="${item.id}">
          💜 ${Number(item.likes_count) || 0}
        </button>

        <button class="action-btn" data-action="copy" data-id="${item.id}">
          📋 Sao chép
        </button>

        ${isAdmin ? `
          <button class="action-btn" data-action="pin" data-id="${item.id}">
            ${item.pinned ? "Bỏ ghim" : "Ghim"}
          </button>

          <button class="action-btn" data-action="hide" data-id="${item.id}">
            ${item.hidden ? "Hiện lại" : "Ẩn"}
          </button>

          <button class="action-btn" data-action="delete" data-id="${item.id}">
            🗑 Xóa
          </button>
        ` : ""}
      </div>
    </article>
  `).join("");

  $("loadMoreButton").classList.toggle(
    "hidden",
    filtered.length <= visibleLimit
  );
}

// Thống kê quản trị
function updateStats() {
  $("totalMessages").textContent = messages.length;

  $("totalLikes").textContent = messages.reduce(
    (sum, item) => sum + (Number(item.likes_count) || 0),
    0
  );
}

// Gửi lời nhắn - giới hạn 55 giây
messageForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  const name = $("senderName").value.trim();
  const content = $("messageContent").value.trim();

  if (!name || !content) {
    toast("Bạn hãy nhập đầy đủ thông tin nhé!");
    return;
  }

  if (name.length > 40 || content.length > 1000) {
    toast("Tên tối đa 40 ký tự, lời nhắn tối đa 1000 ký tự!");
    return;
  }

  sendButton.disabled = true;
  sendButton.textContent = "Đang gửi...";

  try {
    const { error } = await db.rpc("submit_message", {
      p_name: name,
      p_content: content,
      p_client_token: getVoterToken()
    });

    if (error) {
      console.error("Lỗi gửi lời nhắn:", error);

      if (error.message.includes("55 giây")) {
        toast("Bạn hãy chờ đủ 55 giây rồi gửi tiếp nhé!");
      } else {
        toast("Gửi thất bại: " + error.message);
      }

      return;
    }

    messageForm.reset();
    charCount.textContent = "0/1000";

    toast("Gửi lời nhắn thành công! 💜");
    await loadMessages();

  } catch (error) {
    console.error(error);
    toast("Không thể kết nối Supabase!");

  } finally {
    sendButton.disabled = false;
    sendButton.textContent = "Gửi lời nhắn 💌";
  }
});

// Đếm ký tự
$("messageContent").addEventListener("input", () => {
  charCount.textContent =
    `${$("messageContent").value.length}/1000`;
});

// Tìm kiếm và sắp xếp
searchInput.addEventListener("input", renderMessages);

sortSelect.addEventListener("change", () => {
  visibleLimit = 10;
  renderMessages();
});

// Xem thêm
$("loadMoreButton").addEventListener("click", () => {
  visibleLimit += 10;
  renderMessages();
});

// Các nút trên từng lời nhắn
messagesList.addEventListener("click", async (event) => {
  const button = event.target.closest("button[data-action]");
  if (!button) return;

  const id = button.dataset.id;
  const action = button.dataset.action;
  const item = messages.find((message) => String(message.id) === id);

  if (!item) return;

  if (action === "like") {
    const { error } = await db.rpc("like_message", {
      p_message_id: item.id,
      p_voter_token: getVoterToken()
    });

    if (error) {
      console.error(error);
      toast("Không thể thích lời nhắn!");
      return;
    }

    await loadMessages();
  }

  if (action === "copy") {
    try {
      await navigator.clipboard.writeText(
        `${item.name}: ${item.content}`
      );
      toast("Đã sao chép lời nhắn!");
    } catch {
      toast("Không thể sao chép trên trình duyệt này.");
    }
  }

  if (action === "pin" && isAdmin) {
    const { error } = await db
      .from("messages")
      .update({ pinned: !item.pinned })
      .eq("id", item.id);

    if (error) {
      toast("Không thể thay đổi trạng thái ghim!");
      return;
    }

    toast("Đã cập nhật ghim!");
    await loadMessages();
  }

  if (action === "hide" && isAdmin) {
    const { error } = await db
      .from("messages")
      .update({ hidden: !item.hidden })
      .eq("id", item.id);

    if (error) {
      toast("Không thể thay đổi trạng thái ẩn!");
      return;
    }

    toast("Đã cập nhật trạng thái!");
    await loadMessages();
  }

  if (action === "delete" && isAdmin) {
    if (!confirm("Bạn có chắc muốn xóa lời nhắn này?")) return;

    const { error } = await db
      .from("messages")
      .delete()
      .eq("id", item.id);

    if (error) {
      toast("Xóa thất bại!");
      return;
    }

    toast("Đã xóa lời nhắn!");
    await loadMessages();
  }
});

// Mở cửa sổ đăng nhập
$("adminOpen").addEventListener("click", () => {
  $("adminModal").classList.remove("hidden");
});

// Đóng cửa sổ đăng nhập
$("closeAdminModal").addEventListener("click", () => {
  $("adminModal").classList.add("hidden");
});

// Đăng nhập quản trị
$("loginForm").addEventListener("submit", async (event) => {
  event.preventDefault();

  const email = $("adminEmail").value.trim();
  const password = $("adminPassword").value;

  const { error } = await db.auth.signInWithPassword({
    email,
    password
  });

  if (error) {
    toast("Email hoặc mật khẩu không đúng!");
    return;
  }

  await checkAdmin();
});

// Kiểm tra quyền quản trị
async function checkAdmin() {
  const { data: userData } = await db.auth.getUser();

  if (!userData.user) {
    isAdmin = false;
    $("adminPanel").classList.add("hidden");
    return;
  }

  const { data, error } = await db.rpc("is_admin");

  if (error || data !== true) {
    isAdmin = false;
    await db.auth.signOut();
    $("adminPanel").classList.add("hidden");
    toast("Tài khoản không có quyền quản trị!");
    await loadMessages();
    return;
  }

  isAdmin = true;
  $("adminModal").classList.add("hidden");
  $("adminPanel").classList.remove("hidden");

  toast("Đăng nhập quản trị thành công!");
  await loadMessages();
}

// Đăng xuất
$("logoutButton").addEventListener("click", async () => {
  await db.auth.signOut();
  isAdmin = false;
  $("adminPanel").classList.add("hidden");

  toast("Đã đăng xuất!");
  await loadMessages();
});

// Khởi động website
async function startApp() {
  await checkAdmin();
  await loadMessages();
}

startApp();

// Tự cập nhật dữ liệu mỗi 30 giây
setInterval(loadMessages, 30000);
                
