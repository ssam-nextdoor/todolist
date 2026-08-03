const express = require("express");
const Todo = require("../models/Todo");

const router = express.Router();

/** 앱에서 쓰기 쉽게 _id → id 로 바꿔서 보냄 */
function toClientTodo(doc) {
  const obj = doc.toObject ? doc.toObject() : doc;
  return {
    id: String(obj._id),
    title: obj.title,
    date: obj.date,
    time: obj.time,
    completed: obj.completed,
    createdAt: obj.createdAt,
    updatedAt: obj.updatedAt,
  };
}

/** POST /api/todos — 할 일 추가 */
router.post("/", async (req, res) => {
  try {
    const { title, date, time, completed } = req.body;

    if (!title || !String(title).trim()) {
      return res.status(400).json({ message: "할 일 내용은 필수입니다." });
    }
    if (!date || !String(date).trim()) {
      return res.status(400).json({ message: "날짜(date)는 필수입니다. 예: 2026-07-31" });
    }

    const todo = await Todo.create({
      title: String(title).trim(),
      date: String(date).trim(),
      time: time ? String(time).trim() : "09:00",
      completed: completed === true,
    });

    res.status(201).json(toClientTodo(todo));
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

/** GET /api/todos — 목록 (?date=2026-07-31 로 하루만 필터 가능) */
router.get("/", async (req, res) => {
  try {
    const filter = {};
    if (req.query.date) {
      filter.date = String(req.query.date);
    }

    const todos = await Todo.find(filter).sort({ date: 1, time: 1 });
    res.json(todos.map(toClientTodo));
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
});

/** GET /api/todos/:id — 하나 조회 */
router.get("/:id", async (req, res) => {
  try {
    const todo = await Todo.findById(req.params.id);

    if (!todo) {
      return res.status(404).json({ message: "할 일을 찾을 수 없습니다." });
    }

    res.json(toClientTodo(todo));
  } catch (err) {
    res.status(400).json({ message: "잘못된 id 입니다." });
  }
});

/** PUT /api/todos/:id — 수정 (제목, 날짜, 시간, 완료) */
router.put("/:id", async (req, res) => {
  try {
    const { title, date, time, completed } = req.body;
    const update = {};

    if (title !== undefined) {
      if (!String(title).trim()) {
        return res.status(400).json({ message: "할 일 내용은 필수입니다." });
      }
      update.title = String(title).trim();
    }
    if (date !== undefined) update.date = String(date).trim();
    if (time !== undefined) update.time = String(time).trim();
    if (completed !== undefined) update.completed = Boolean(completed);

    const todo = await Todo.findByIdAndUpdate(req.params.id, update, {
      new: true,
      runValidators: true,
    });

    if (!todo) {
      return res.status(404).json({ message: "할 일을 찾을 수 없습니다." });
    }

    res.json(toClientTodo(todo));
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
});

/** DELETE /api/todos/:id — 삭제 */
router.delete("/:id", async (req, res) => {
  try {
    const todo = await Todo.findByIdAndDelete(req.params.id);

    if (!todo) {
      return res.status(404).json({ message: "할 일을 찾을 수 없습니다." });
    }

    res.json({ message: "삭제되었습니다.", id: String(todo._id) });
  } catch (err) {
    res.status(400).json({ message: "잘못된 id 입니다." });
  }
});

module.exports = router;
