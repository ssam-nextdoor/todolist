const mongoose = require("mongoose");

const todoSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: [true, "할 일 내용은 필수입니다."],
      trim: true,
      maxlength: 80,
    },
    date: {
      type: String,
      required: [true, "날짜는 필수입니다."],
      match: [/^\d{4}-\d{2}-\d{2}$/, "날짜 형식은 yyyy-MM-dd 이어야 합니다."],
    },
    time: {
      type: String,
      default: "09:00",
      match: [/^\d{2}:\d{2}$/, "시간 형식은 HH:mm 이어야 합니다."],
    },
    completed: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  }
);

todoSchema.index({ date: 1, time: 1 });

module.exports = mongoose.model("Todo", todoSchema);
