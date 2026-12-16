# 项目列表 API

`GET /v1/projects`

获取当前账号有权访问的项目列表，按最近更新时间倒序返回。请求需携带 `Authorization: Bearer <token>`。

## 请求参数

| 参数 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `limit` | integer | `20` | 单页返回数量，范围 `1–100` |
| `cursor` | string | — | 分页游标，首次请求时省略 |
| `status` | string | `active` | 状态筛选：`active`、`archived` |

## 响应字段

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `items` | array | 项目对象列表（`id`、`name`、`status`、`updated_at`） |
| `next_cursor` | string | 下一页请求游标 |
| `request_id` | string | 链路追踪 ID，用于排查异常 |

## 分页规则

将响应中的 `next_cursor` 原样传入下一次请求的 `cursor` 参数。

## 首次请求

```http
GET /v1/projects?limit=2&status=active HTTP/1.1
Authorization: Bearer ak_live_••••••••
```

完整响应见同目录 `examples/first.json`。
