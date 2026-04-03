---
name: ddd-hexagonal
description: DDD + 六边形架构 + CQRS + EDA + Event Sourcing 混合架构开发指南。当开发服务端业务模块、创建领域模型、实现命令/查询处理器、设计事件驱动流程时使用。触发词 - 领域模块、聚合根、命令处理器、事件溯源、CQRS、六边形架构、业务逻辑、仓储。
---

# DDD + 六边形架构开发指南

本项目服务端业务模块开发遵循 **DDD + 六边形架构 + CQRS + EDA + Event Sourcing** 混合架构。

## 架构模式

| 模式                           | 解决的问题         | 应用场景                |
| :----------------------------- | :----------------- | :---------------------- |
| **DDD（领域驱动设计）**        | 复杂业务领域建模   | IAM（身份、租户、权限） |
| **Hexagonal（六边形架构）**    | 业务核心与技术解耦 | 所有领域模块            |
| **CQRS（命令查询分离）**       | 读写分离           | 所有写操作              |
| **Event Sourcing（事件溯源）** | 完整审计，时间旅行 | 租户生命周期            |
| **EDA（事件驱动架构）**        | 松耦合跨域通信     | 跨模块事件传递          |

## 架构层级

```
┌─────────────────────────────────────────────────────────────────┐
│                      Presentation Layer                          │
│     Controllers, Resolvers, DTOs, Guards, Middlewares            │
├─────────────────────────────────────────────────────────────────┤
│                      Application Layer                           │
│     Commands, Queries, Handlers, Application Services            │
├─────────────────────────────────────────────────────────────────┤
│                        Domain Layer                              │
│  Aggregates, Entities, Value Objects, Domain Events, Ports       │
├─────────────────────────────────────────────────────────────────┤
│                    Infrastructure Layer                          │
│   Repository Implementations, Adapters, Projections, Consumers   │
└─────────────────────────────────────────────────────────────────┘
```

## 依赖规则

| 层级               | 可以依赖               | 禁止依赖                       |
| :----------------- | :--------------------- | :----------------------------- |
| **Domain**         | 无                     | NestJS、ORM、数据库、HTTP 框架 |
| **Application**    | Domain                 | Infrastructure 实现            |
| **Infrastructure** | Domain（仅 Port 接口） | Application、Presentation      |
| **Presentation**   | Application            | Domain、Infrastructure 实现    |

## 核心原则

### 1. 领域纯净

- 领域层不依赖任何外部框架
- 使用纯 TypeScript，可独立单元测试
- 业务规则封装在领域模型中

### 2. 端口/适配器分离

- Primary Port：领域层定义的命令/查询接口
- Primary Adapter：Controller 调用 Application 层
- Secondary Port：领域层定义的仓储接口
- Secondary Adapter：Infrastructure 层实现仓储

### 3. 事件驱动

- 状态变更发布领域事件
- 跨模块通过集成事件通信
- 使用 Kafka 作为事件总线

### 4. 命名规范

| 组件类型   | 文件命名                 | 类命名                                                                |
| :--------- | :----------------------- | :-------------------------------------------------------------------- |
| 聚合根     | `*.aggregate.ts`         | `Tenant`                                                              |
| 实体       | `*.entity.ts`            | `AuditLog`                                                            |
| 值对象     | `*.vo.ts`                | `TenantId`, `TenantPlan`                                              |
| 领域事件   | `*.event.ts`             | `TenantCreatedEvent`                                                  |
| 业务规则   | `*.rules.ts`             | `TenantMustHaveNameRule`                                              |
| 规格模式   | `*.specification.ts`     | `ActiveTenantSpecification`                                           |
| 命令       | `*.command.ts`           | `CreateTenantCommand`                                                 |
| 命令处理器 | `*.handler.ts`           | `CreateTenantHandler`                                                 |
| 查询       | `*.query.ts`             | `GetTenantQuery`                                                      |
| 仓储接口   | `*.repository.ts`        | `ITenantRepository`                                                   |
| 仓储实现   | `*.repository.<tech>.ts` | `tenant.repository.mikro-orm.ts`, `audit-log.repository.in-memory.ts` |

## 模块目录结构

```
libs/iam/tenancy/src/
├── domain/                        # 领域层
│   ├── events/                    # 领域事件
│   ├── exceptions/                # 领域异常
│   ├── model/                     # 聚合根、实体、值对象
│   ├── ports/                     # 端口接口
│   ├── repositories/              # 仓储接口
│   ├── rules/                     # 业务规则
│   ├── services/                  # 领域服务
│   └── specifications/            # 规格模式
│
├── application/                   # 应用层
│   ├── commands/
│   │   ├── *.command.ts           # 命令定义
│   │   └── handlers/
│   │       └── *.handler.ts       # 命令处理器
│   ├── queries/
│   │   ├── *.query.ts             # 查询定义
│   │   └── handlers/
│   │       └── *.handler.ts       # 查询处理器
│   ├── dto/                       # DTO
│   └── services/                  # 应用服务
│
├── infrastructure/                # 基础设施层
│   ├── adapters/
│   │   ├── primary/               # 驱动适配器
│   │   └── secondary/             # 被驱动适配器
│   ├── consumers/                 # 事件消费者
│   ├── event-handlers/            # 事件处理器
│   ├── persistence/               # 持久化
│   ├── projections/               # 投影器
│   └── scheduling/                # 调度任务
│
└── presentation/                  # 表现层
    └── nest/
        ├── controllers/           # 控制器
        ├── guards/                # 守卫
        ├── services/              # 服务
        └── *.module.ts            # NestJS 模块
```

## 开发流程

### 1. 创建领域模型

```typescript
// domain/model/tenant.aggregate.ts
export class Tenant {
  private constructor(private props: TenantProps) {}

  static create(
    id: TenantId,
    name: string,
    slug: string,
    plan: TenantPlan,
  ): Tenant {
    new TenantMustHaveNameRule(name).check();
    new TenantMustHaveValidSlugRule(slug).check();

    const tenant = new Tenant({
      id,
      name,
      slug,
      plan,
      status: TenantStatus.ACTIVE,
    });
    tenant.addDomainEvent(new TenantCreatedEvent(tenant));
    return tenant;
  }

  activate(): void {
    this.props.status = TenantStatus.ACTIVE;
    this.addDomainEvent(new TenantActivatedEvent(this));
  }
}
```

### 2. 定义仓储接口

```typescript
// domain/repositories/tenant.repository.ts
export interface ITenantRepository {
  findById(id: TenantId): Promise<Tenant | null>;
  findBySlug(slug: string): Promise<Tenant | null>;
  save(tenant: Tenant): Promise<void>;
  delete(id: TenantId): Promise<void>;
}
```

### 3. 创建命令和处理器

```typescript
// application/commands/create-tenant.command.ts
export interface CreateTenantCommand {
  readonly type: 'create.tenant';
  readonly name: string;
  readonly slug: string;
  readonly plan: TenantPlanValue;
}

// application/commands/handlers/create-tenant.handler.ts
@Injectable()
export class CreateTenantHandler
  implements ICommandHandler<CreateTenantCommand>
{
  constructor(
    private readonly tenantRepository: ITenantRepository,
    private readonly eventBus: EventBus,
  ) {}

  async execute(command: CreateTenantCommand): Promise<TenantId> {
    const tenant = Tenant.create(
      TenantId.generate(),
      command.name,
      command.slug,
      TenantPlan.create(command.plan),
    );

    await this.tenantRepository.save(tenant);
    await this.eventBus.publishAll(tenant.domainEvents);

    return tenant.id;
  }
}
```

### 4. 实现仓储

```typescript
// infrastructure/persistence/tenant.repository.impl.ts
@Injectable()
export class TenantRepositoryImpl implements ITenantRepository {
  constructor(private readonly em: EntityManager) {}

  async findById(id: TenantId): Promise<Tenant | null> {
    const entity = await this.em.findOne(TenantEntity, { id: id.toString() });
    return entity ? this.toDomain(entity) : null;
  }

  async save(tenant: Tenant): Promise<void> {
    const entity = this.toEntity(tenant);
    await this.em.persistAndFlush(entity);
  }
}
```

### 5. 创建控制器

```typescript
// presentation/nest/controllers/tenant.controller.ts
@Controller('tenants')
export class TenantController {
  constructor(private readonly commandBus: CommandBus) {}

  @Post()
  async create(@Body() dto: CreateTenantDto): Promise<TenantId> {
    return this.commandBus.execute({
      type: 'create.tenant',
      ...dto,
    });
  }
}
```

## 数据流

### 命令流（写操作）

```mermaid
flowchart TD
    A["HTTP Request"] --> B["Controller"]
    B --> C["Command"]
    C --> D["CommandHandler"]
    D --> E["Domain Logic"]
    E --> F["Domain Events"]
    D --> G["Repository.save()"]
    D --> H["EventBus.publish()"]
```

### 查询流（读操作）

```mermaid
flowchart TD
    A["HTTP Request"] --> B["Controller"]
    B --> C["Query"]
    C --> D["QueryHandler"]
    D --> E["Repository.find()"]
    E --> F["数据库"]
    F --> G["DTO"]
```

## 关键接口

### EventStorePort

```typescript
export interface EventStorePort {
  append(
    aggregateId: string,
    events: StoredEvent[],
    expectedVersion?: number,
  ): Promise<void>;
  load(aggregateId: string): Promise<EventStream>;
  loadFromVersion(
    aggregateId: string,
    fromVersion: number,
  ): Promise<EventStream>;
  hasEvents(aggregateId: string): Promise<boolean>;
}
```

### CommandHandler

```typescript
export interface ICommandHandler<
  TCommand extends ICommand = ICommand,
  TResult = unknown,
> {
  execute(command: TCommand): Promise<TResult>;
}
```

### QueryHandler

```typescript
export interface IQueryHandler<
  TQuery extends IQuery = IQuery,
  TResult = unknown,
> {
  execute(query: TQuery): Promise<TResult>;
}
```

## 测试要求

| 模块类型   | 最低覆盖率 | 目标覆盖率 |
| :--------- | :--------- | :--------- |
| 领域层     | 90%        | 95%+       |
| 应用层     | 80%        | 85%+       |
| 基础设施层 | 70%        | 80%+       |
| 共享模块   | 80%        | 85%+       |

## 检查清单

创建新领域模块时，确保：

- [ ] 领域层无外部依赖（NestJS、ORM 等）
- [ ] 聚合根封装业务规则
- [ ] 状态变更发布领域事件
- [ ] 仓储接口在领域层定义
- [ ] 命令/查询处理器在应用层
- [ ] 基础设施层实现仓储接口
- [ ] 控制器只调用应用层
- [ ] 文件命名遵循规范
- [ ] 测试覆盖率达到要求

## 相关文档

详细文档位于 `.opencode/skills/ddd-hexagonal/docs/` 目录：

- `docs/archi/archi-01-structure.md` - 项目结构
- `docs/archi/archi-02-domain.md` - 领域层设计
- `docs/archi/archi-03-event-store.md` - 事件存储
- `docs/archi/archi-04-cqrs.md` - CQRS 模式
- `docs/archi/archi-05-eda.md` - 事件驱动架构
- `docs/archi/archi-06-multi-tenant.md` - 多租户实现
- `docs/spec/spec-01-naming.md` - 命名规范
- `docs/spec/spec-02-layers.md` - 分层约定
- `docs/spec/spec-03-testing.md` - 测试约定
